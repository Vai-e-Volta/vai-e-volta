"""Create a rental proposal and notify the listing owner (F-34; RN-36 to RN-45, RN-52)."""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import not_, select
from sqlalchemy.orm import Session

from app.config import settings
from app.errors import ApiError
from app.models import Category, Listing, ListingPhoto, Rental, Tag, User, listing_tags
from app.services.notifications import create_notification
from app.services.proposal_expiry import pending_is_expired
from app.services.rental_period import rental_days
from app.services.rental_situation import today_br


def _overlaps(start: date, end: date):
    return (Rental.start_date <= end, Rental.end_date >= start)


def create_rental_proposal(
    db: Session, user: User, listing_id: int, start_date: date, end_date: date
) -> int:
    # Lock the listing first, like acceptance and lifecycle changes, to serialize availability.
    row = db.execute(
        select(Listing, User)
        .join(User, User.id == Listing.owner_id)
        .where(Listing.id == listing_id)
        .with_for_update(of=Listing)
    ).one_or_none()
    if row is None:
        raise ApiError(status_code=404, code="LISTING_NOT_FOUND", message="Anúncio não encontrado.")
    listing, owner = row
    if listing.status != "active" or owner.deleted_at is not None:
        raise ApiError(
            status_code=409,
            code="LISTING_UNAVAILABLE",
            message="Este anúncio não está disponível para propostas.",
        )
    if listing.owner_id == user.id:
        raise ApiError(
            status_code=403, code="FORBIDDEN", message="Você não pode propor aluguel para seu item."
        )
    if start_date > end_date:
        raise ApiError(
            status_code=422,
            code="INVALID_PERIOD",
            message="A data inicial deve ser anterior à final.",
        )

    today = today_br()
    if start_date < today:
        raise ApiError(
            status_code=422,
            code="INVALID_PERIOD",
            message="A data inicial não pode estar no passado.",
        )
    if start_date < listing.available_from or end_date > listing.available_until:
        raise ApiError(
            status_code=422,
            code="OUTSIDE_AVAILABILITY_WINDOW",
            message="O período deve ficar dentro da janela de disponibilidade do anúncio.",
        )

    days = rental_days(start_date, end_date)
    if days > listing.max_days:
        raise ApiError(
            status_code=422,
            code="MAX_DAYS_EXCEEDED",
            message="O período excede a duração máxima deste anúncio.",
        )

    now = datetime.now(UTC)
    overlaps = _overlaps(start_date, end_date)
    booked = db.scalar(
        select(Rental.id)
        .where(
            Rental.listing_id == listing.id,
            Rental.status.in_(("accepted", "completed")),
            *overlaps,
        )
        .limit(1)
    )
    if booked is not None:
        raise ApiError(
            status_code=409,
            code="RENTAL_OVERLAP",
            message="Este período já está reservado.",
        )
    duplicate = db.scalar(
        select(Rental.id)
        .where(
            Rental.listing_id == listing.id,
            Rental.renter_id == user.id,
            Rental.status == "pending",
            not_(pending_is_expired(now)),
            *overlaps,
        )
        .limit(1)
    )
    if duplicate is not None:
        raise ApiError(
            status_code=409,
            code="DUPLICATE_PROPOSAL",
            message="Você já tem uma proposta pendente para este período.",
        )

    category = db.scalar(select(Category.name).where(Category.id == listing.category_id))
    tags = list(
        db.scalars(
            select(Tag.name)
            .join(listing_tags, listing_tags.c.tag_id == Tag.id)
            .where(listing_tags.c.listing_id == listing.id)
            .order_by(Tag.name)
        )
    )
    photos = list(
        db.scalars(
            select(ListingPhoto.filename)
            .where(ListingPhoto.listing_id == listing.id)
            .order_by(ListingPhoto.position)
        )
    )
    snapshot: dict[str, Any] = {
        "title": listing.title,
        "description": listing.description,
        "daily_price": str(listing.daily_price),
        "max_days": listing.max_days,
        "category": category,
        "tags": tags,
        "photos": photos,
        "pickup_cep": listing.pickup_cep,
        "pickup_street": listing.pickup_street,
        "pickup_number": listing.pickup_number,
        "pickup_complement": listing.pickup_complement,
        "pickup_neighborhood": listing.pickup_neighborhood,
        "pickup_city": listing.pickup_city,
        "pickup_state": listing.pickup_state,
    }
    rental = Rental(
        listing_id=listing.id,
        renter_id=user.id,
        start_date=start_date,
        end_date=end_date,
        status="pending",
        daily_price_snapshot=listing.daily_price,
        estimated_total=listing.daily_price * Decimal(days),
        listing_snapshot=snapshot,
        created_at=now,
        expires_at=now + timedelta(hours=settings.PROPOSAL_TTL_HOURS),
    )
    db.add(rental)
    db.flush()
    create_notification(
        db,
        owner.id,
        "proposal_received",
        rental.id,
        {
            "listing_id": listing.id,
            "listing_title": listing.title,
            "renter_username": user.username,
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
        },
    )
    db.commit()
    return rental.id
