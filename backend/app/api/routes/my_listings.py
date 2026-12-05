from typing import Literal

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy import and_, case, exists, func, or_, select
from sqlalchemy.orm import Session

from app.api.routes.auth import get_current_user
from app.db import get_db
from app.errors import ApiError
from app.models import Listing, ListingPhoto, Rental, User
from app.schemas.my_listings import MyListing, MyListingsResponse
from app.schemas.registration import ApiErrorResponse
from app.services.feed import _decode_cursor, _encode_cursor
from app.services.rental_situation import today_br

router = APIRouter(prefix="/api/me/listings", tags=["listings"])


def _cover_subquery():
    return (
        select(ListingPhoto.filename)
        .where(ListingPhoto.listing_id == Listing.id, ListingPhoto.position == 1)
        .correlate(Listing)
        .scalar_subquery()
    )


def _situation_expr():
    today = today_br()
    active_rental = exists(
        select(Rental.id).where(
            Rental.listing_id == Listing.id,
            Rental.status == "accepted",
            Rental.start_date <= today,
            Rental.end_date >= today,
        )
    )
    return case((active_rental, "rented"), else_="available")


@router.get(
    "",
    response_model=MyListingsResponse,
    responses={400: {"model": ApiErrorResponse}, 401: {"model": ApiErrorResponse}},
)
def my_listings(
    scope: Literal["active", "history"] = Query(default="active"),
    limit: int = Query(default=20, ge=1, le=50),
    cursor: str | None = Query(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MyListingsResponse:
    conditions = [Listing.owner_id == user.id]
    conditions.append(
        Listing.status == "active" if scope == "active" else Listing.status != "active"
    )
    total = db.scalar(select(func.count(Listing.id)).where(*conditions)) or 0
    if cursor:
        created_at, listing_id = _decode_cursor(cursor)
        conditions.append(
            or_(
                Listing.created_at < created_at,
                and_(Listing.created_at == created_at, Listing.id < listing_id),
            )
        )
    rows = db.execute(
        select(Listing, _cover_subquery(), _situation_expr())
        .where(*conditions)
        .order_by(Listing.created_at.desc(), Listing.id.desc())
        .limit(limit + 1)
    ).all()
    items = [
        MyListing.model_validate(listing).model_copy(
            update={"cover_photo": photo, "situation": situation}
        )
        for listing, photo, situation in rows[:limit]
    ]
    next_cursor = _encode_cursor(items[-1].created_at, items[-1].id) if len(rows) > limit else None
    return MyListingsResponse(items=items, next_cursor=next_cursor, total=total)


@router.get(
    "/{listing_id}",
    response_model=MyListing,
    responses={
        401: {"model": ApiErrorResponse},
        403: {"model": ApiErrorResponse},
        404: {"model": ApiErrorResponse},
    },
)
def my_listing_detail(
    listing_id: int = Path(ge=1),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> MyListing:
    row = db.execute(
        select(Listing, _cover_subquery(), _situation_expr()).where(Listing.id == listing_id)
    ).one_or_none()
    if row is None:
        raise ApiError(
            status_code=404,
            code="LISTING_NOT_FOUND",
            message="Anúncio não encontrado.",
        )
    listing, photo, situation = row
    if listing.owner_id != user.id:
        raise ApiError(
            status_code=403,
            code="FORBIDDEN",
            message="Só o dono pode consultar os dados completos deste anúncio.",
        )
    return MyListing.model_validate(listing).model_copy(
        update={"cover_photo": photo, "situation": situation}
    )
