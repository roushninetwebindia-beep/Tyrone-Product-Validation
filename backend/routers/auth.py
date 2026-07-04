from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from auth import issue_token, require_admin_auth, verify_password
from database import get_db
from models import AdminUser

router = APIRouter(prefix="/auth/admin", tags=["Admin Auth"])


class LoginBody(BaseModel):
    username: str
    password: str


@router.post("/login")
def admin_login(body: LoginBody, db: Session = Depends(get_db)):
    user = db.query(AdminUser).filter(AdminUser.username == body.username).first()
    if not user or not user.is_active or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid username or password")

    token = issue_token(user.username)
    return {"token": token, "username": user.username}


@router.get("/me")
def admin_me(username: str = Depends(require_admin_auth)):
    return {"username": username}
