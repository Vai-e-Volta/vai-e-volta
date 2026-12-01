from __future__ import annotations

from datetime import timedelta
from decimal import Decimal

from test_return_request import return_context as return_context

from sqlalchemy.orm import Session

from app.db import get_engine
from app.models import Rental
from app.services.rental_situation import today_br


def test_API_RNT_13_DB_RNT_01_early_return_releases_dates_and_recalculates_total(return_context):
    ctx = return_context
    rental_id = ctx["rental_id"]
    today = today_br()
    with Session(get_engine()) as session:
        rental = session.get(Rental, rental_id)
        assert rental is not None
        rental.start_date = today - timedelta(days=2)
        rental.end_date = today + timedelta(days=3)
        rental.estimated_total = Decimal("150.00")
        rental.return_requested_at = rental.created_at
        session.commit()

    response = ctx["owner"].post(f"/api/rentals/{rental_id}/complete")

    assert response.status_code == 204
    with Session(get_engine()) as session:
        rental = session.get(Rental, rental_id)
        assert rental is not None
        assert rental.status == "completed"
        assert rental.returned_on == today
        assert rental.original_end_date == today + timedelta(days=3)
        assert rental.end_date == today
        assert rental.estimated_total == Decimal("75.00")

        # A completed rental still blocks its used inclusive dates, but not the dates released
        # by the early return (RN-42 / DB-RNT-01).
        replacement = Rental(
            listing_id=rental.listing_id,
            renter_id=ctx["outsider_id"],
            start_date=today + timedelta(days=1),
            end_date=today + timedelta(days=2),
            status="accepted",
            daily_price_snapshot=rental.daily_price_snapshot,
            estimated_total=Decimal("50.00"),
            listing_snapshot=rental.listing_snapshot,
            expires_at=rental.expires_at,
        )
        session.add(replacement)
        session.commit()
        session.delete(replacement)
        session.commit()


def test_completion_without_early_return_keeps_original_period(return_context):
    ctx = return_context
    rental_id = ctx["rental_id"]
    today = today_br()
    with Session(get_engine()) as session:
        rental = session.get(Rental, rental_id)
        assert rental is not None
        rental.end_date = today + timedelta(days=3)
        rental.return_requested_at = None
        session.commit()

    response = ctx["owner"].post(f"/api/rentals/{rental_id}/complete")

    assert response.status_code == 204
    with Session(get_engine()) as session:
        rental = session.get(Rental, rental_id)
        assert rental is not None
        assert rental.status == "completed"
        assert rental.returned_on == today
        assert rental.end_date == today + timedelta(days=3)
        assert rental.original_end_date is None
        assert rental.estimated_total == Decimal("100.00")
