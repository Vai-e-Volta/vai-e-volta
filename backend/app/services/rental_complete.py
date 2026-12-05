"""Owner marks a rental as returned (F-40; RN-64).

The early return shortens the booked period and recalculates the estimated value. The notice to the
renter is H023-2.
"""

from __future__ import annotations

from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.models import Listing, Rental, User
from app.services.notifications import create_notification
from app.services.rental_situation import today_br


def mark_rental_returned(db: Session, user: User, rental_id: int) -> None:
    rental = db.get(Rental, rental_id)
    if rental is None:
        raise ApiError(status_code=404, code="RENTAL_NOT_FOUND", message="Aluguel não encontrado.")

    # RN-64: only the owner marks the return. Checked before taking the lock.
    owner_id = db.scalar(select(Listing.owner_id).where(Listing.id == rental.listing_id))
    if owner_id != user.id:
        raise ApiError(
            status_code=403,
            code="FORBIDDEN",
            message="Somente o dono pode marcar o aluguel como devolvido.",
        )

    # A concurrent cancellation must finish before the state is inspected.
    rental = db.scalars(
        select(Rental)
        .where(Rental.id == rental_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).one()

    today = today_br(datetime.now(UTC))
    if rental.status != "accepted" or rental.start_date > today:
        raise ApiError(
            status_code=409,
            code="INVALID_STATE",
            message="Só um aluguel aceito e já iniciado pode ser marcado como devolvido.",
        )

    # A requested early return frees the unused dates as soon as the owner confirms it.
    # Update end_date in the same transaction as the status so rentals_no_overlap sees the
    # shorter period and another proposal can use the released dates.
    if rental.return_requested_at is not None and today < rental.end_date:
        rental.original_end_date = rental.end_date
        rental.end_date = today
        rental.estimated_total = rental.daily_price_snapshot * Decimal(
            (today - rental.start_date).days + 1
        )

    # An overdue rental can be completed like any other: lateness has no fine and no block.
    rental.status = "completed"
    rental.returned_on = today
    create_notification(
        db,
        rental.renter_id,
        "rental_completed",
        rental.id,
        {
            "listing_id": rental.listing_id,
            "listing_title": rental.listing_snapshot.get("title", "Anúncio indisponível"),
            "returned_on": today.isoformat(),
            "estimated_total": str(rental.estimated_total),
        },
    )
    db.commit()
