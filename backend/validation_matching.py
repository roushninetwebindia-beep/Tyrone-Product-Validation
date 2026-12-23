from __future__ import annotations

import re

from models import Product, ValidationCheck


def _normalized(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", value.casefold())


def check_matches_product(check: ValidationCheck, product: Product) -> bool:
    platform_model = _normalized(check.platform_model or "")
    if not platform_model:
        return False

    identifiers = (product.model, product.sku or "", product.mpn or "")
    return any(
        (identifier := _normalized(value)) == platform_model
        or (
            len(identifier) >= 5
            and (identifier in platform_model or platform_model in identifier)
        )
        for value in identifiers
        if value
    )
