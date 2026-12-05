from __future__ import annotations

from fastapi import APIRouter, Depends, Path, status
from sqlalchemy.orm import Session

from app.api.routes.auth import get_current_user
from app.db import get_db
from app.models import User
from app.schemas.registration import ApiErrorResponse
from app.schemas.rentals import RentalProposalCreated, RentalProposalRequest
from app.services.rental_proposal import create_rental_proposal

router = APIRouter(prefix="/api/listings", tags=["rentals"])


@router.post(
    "/{listing_id}/rentals",
    response_model=RentalProposalCreated,
    status_code=status.HTTP_201_CREATED,
    responses={
        401: {"model": ApiErrorResponse, "description": "Sessão inválida"},
        403: {"model": ApiErrorResponse, "description": "Não é possível alugar o próprio item"},
        404: {"model": ApiErrorResponse, "description": "Anúncio não encontrado"},
        409: {"model": ApiErrorResponse, "description": "Anúncio ou período indisponível"},
        422: {"model": ApiErrorResponse, "description": "Período inválido"},
    },
)
def propose_rental(
    payload: RentalProposalRequest,
    listing_id: int = Path(ge=1),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> RentalProposalCreated:
    rental_id = create_rental_proposal(db, user, listing_id, payload.start_date, payload.end_date)
    return RentalProposalCreated(id=rental_id)
