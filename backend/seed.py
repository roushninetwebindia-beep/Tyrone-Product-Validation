"""
seed.py — Populate the DB with the mock data that was previously hard-coded
          in Products.tsx and Specifications.tsx.

Run once:  python seed.py
Re-running is safe — it clears existing rows first.
"""

from database import SessionLocal, engine, ensure_download_visibility_column, ensure_product_image_url_column
from models import (
    Base, Product, ProductSpec, SpecSection, SpecRow, Part, Download
)

# Create all tables
Base.metadata.create_all(bind=engine)
ensure_product_image_url_column()
ensure_download_visibility_column()


# ---------------------------------------------------------------------------
# Raw seed data (mirrors the frontend mock data exactly)
# ---------------------------------------------------------------------------

PRODUCTS_SEED = [
    {
        "id": 1,
        "title": "X13DEI-T Dual Xeon Server Board",
        "model": "TV-X13DEI-T · E-ATX, 12\" × 13\"",
        "category": "Server Boards",
        "description": (
            "Dual 4th Gen Intel Xeon Scalable processor board with 32 DDR5 ECC RDIMM/LRDIMM "
            "slots supporting up to 8TB. Features 4× PCIe 5.0 x16 slots, dual 10GbE LAN, "
            "and full IPMI 2.0 out-of-band management."
        ),
        "badge": "NEW",
        "featured": True,
        "eyebrow": "Enterprise Server Motherboard",
        "subtitle": "Dual 4th Gen Xeon Scalable — E-ATX, 12\" × 13\"",
        "sku": "TV-X13DEI-T",
        "mpn": "X13DEI-T-DUAL",
        "ean": "0672042312001",
        "specs": [
            "Dual LGA4677", "32× DDR5 Slots", "8TB Max RAM",
            "4× PCIe 5.0 x16", "Dual 10GbE", "IPMI 2.0", "8× NVMe M.2"
        ],
    },
    {
        "id": 2,
        "title": "X13SRA-TF Single Xeon AI Board",
        "model": "TV-X13SRA-TF · ATX",
        "category": "Server Boards",
        "description": (
            "Single 4th Gen Xeon Scalable with 16 DDR5 slots, 3× PCIe 5.0 x16 for GPU "
            "accelerators, and 100GbE QSFP28 networking."
        ),
        "badge": "AI READY",
        "featured": False,
        "eyebrow": "AI-Optimised Server Board",
        "subtitle": "Single 4th Gen Xeon Scalable — ATX",
        "sku": "TV-X13SRA-TF",
        "mpn": "X13SRA-TF-AI",
        "ean": "0672042312002",
        "specs": [
            "Single LGA4677", "16× DDR5", "4TB Max RAM", "3× PCIe 5.0", "100GbE"
        ],
    },
    {
        "id": 3,
        "title": "X12DPi-NT6 Dual Socket Board",
        "model": "TV-X12DPi-NT6 · E-ATX",
        "category": "Server Boards",
        "description": (
            "Proven dual 3rd Gen Xeon platform with 16 DDR4 slots, PCIe 4.0 expansion, "
            "and dual 10GbE on-board networking."
        ),
        "badge": "BESTSELLER",
        "featured": False,
        "eyebrow": "Dual-Socket Server Motherboard",
        "subtitle": "Dual 3rd Gen Xeon Scalable — E-ATX",
        "sku": "TV-X12DPi-NT6",
        "mpn": "X12DPI-NT6-DS",
        "ean": "0672042312003",
        "specs": [
            "Dual LGA4189", "16× DDR4", "2TB Max RAM", "PCIe 4.0", "Dual 10GbE"
        ],
    },
    {
        "id": 4,
        "title": "H13SSI-NT AMD EPYC 9004 Board",
        "model": "  TV-H13SSI-NT · ATX",
        "category": "Server Boards",
        "description": (
            "Single AMD EPYC 9004 series processor with 12 DDR5 channels, "
            "PCIe 5.0 x16 support, and enterprise BMC management."
        ),
        "badge": None,
        "featured": False,
        "eyebrow": "AMD EPYC Server Motherboard",
        "subtitle": "Single AMD EPYC 9004 — ATX",
        "sku": "TV-H13SSI-NT",
        "mpn": "H13SSI-NT-EPYC",
        "ean": "0672042312004",
        "specs": [
            "Single EPYC 9004", "12× DDR5 Channels", "6TB Max RAM", "PCIe 5.0 x16", "BMC"
        ],
    },
    {
        "id": 5,
        "title": "C9Z790-CGW Workstation Board",
        "model": "TV-C9Z790-CGW · ATX",
        "category": "Server Boards",
        "description": (
            "Intel Z790 platform for 12th/13th Gen Core, 4× DDR5 slots, PCIe 5.0 M.2, "
            "and Thunderbolt 4 — for professional creators."
        ),
        "badge": "NEW",
        "featured": False,
        "eyebrow": "Professional Workstation Board",
        "subtitle": "Intel Z790 — 12th/13th Gen Core — ATX",
        "sku": "TV-C9Z790-CGW",
        "mpn": "C9Z790-CGW-WS",
        "ean": "0672042312005",
        "specs": [
            "LGA1700", "4× DDR5", "192GB Max RAM", "PCIe 5.0", "Thunderbolt 4"
        ],
    },
    {
        "id": 6,
        "title": "X13SAE-F Micro-ATX Server Board",
        "model": "TV-X13SAE-F · MicroATX",
        "category": "Server Boards",
        "description": (
            "Compact Micro-ATX 4th Gen Xeon E single processor board for dense deployments. "
            "8× DDR5 UDIMM, dual 2.5GbE, IPMI."
        ),
        "badge": None,
        "featured": False,
        "eyebrow": "Compact Server Motherboard",
        "subtitle": "Single 4th Gen Xeon E — Micro-ATX",
        "sku": "TV-X13SAE-F",
        "mpn": "X13SAE-F-MATX",
        "ean": "0672042312006",
        "specs": [
            "Single LGA4677", "8× DDR5 UDIMM", "1TB Max RAM", "Dual 2.5GbE", "IPMI 2.0"
        ],
    },
]

# ------------------------------------------------------------------
# Specification data — shared template used for all products.
# Product 1 gets the full spec set from Specifications.tsx.
# Other products get a sensible subset.
# ------------------------------------------------------------------

def _spec_sections_for(product_id: int):
    """Return spec sections + rows for a given product_id."""

    if product_id == 1:
        return [
            # ── OVERVIEW TAB ────────────────────────────────────────────
            {
                "tab": "overview", "name": "Product Summary", "accent": None, "order": 0,
                "rows": [
                    ("Form Factor", "4U Rackmount / Tower (convertible)"),
                    ("CPU", "Dual 4th Gen Intel® Xeon® Scalable (LGA-4677)"),
                    ("Chipset", "Intel® C741"),
                    ("Memory", "Up to 8TB DDR5 ECC Registered, 32× DIMM slots"),
                    ("Network", "4× 1GbE (Intel® i350) + 1× Dedicated IPMI LAN"),
                    ("Power", "2× 2000W Redundant Titanium PSU (96%+)"),
                    ("Dimensions", "482 × 218 × 759 mm (W × H × D)"),
                    ("Weight", "Approx. 28.5 kg (empty chassis)"),
                    ("Operating Temp", "10°C ~ 35°C (50°F ~ 95°F)"),
                ],
            },
            # ── SPECS TAB ───────────────────────────────────────────────
            {
                "tab": "specs", "name": "Processor", "accent": "red", "order": 0,
                "rows": [
                    ("CPU Socket", "LGA-4677, Dual processor support"),
                    ("CPU Generation", "4th Gen Intel® Xeon® Scalable (Sapphire Rapids)"),
                    ("Max TDP", "700W total (2× 350W per socket)"),
                    ("Chipset", "Intel® C741 Platform Controller Hub"),
                ],
            },
            {
                "tab": "specs", "name": "Memory", "accent": "blue", "order": 1,
                "rows": [
                    ("Technology", "DDR5 ECC Registered DIMM"),
                    ("DIMM Slots", "32× (16 per CPU)"),
                    ("Max Capacity", "8TB (32× 256GB 3DS RDIMMs)"),
                    ("Speed", "Up to DDR5-4800MHz"),
                ],
            },
            {
                "tab": "specs", "name": "Expansion", "accent": None, "order": 2,
                "rows": [
                    ("PCIe 5.0 Slots", "8× PCIe 5.0 x16 (full-height, full-length)"),
                    ("PCIe 4.0 Slots", "4× PCIe 4.0 x8"),
                    ("M.2 NVMe", "8× M.2 PCIe 4.0 x4 (2280 / 22110)"),
                    ("GPU Support", "Up to 8× double-width GPU cards"),
                ],
            },
            {
                "tab": "specs", "name": "Storage", "accent": "red", "order": 3,
                "rows": [
                    ("Hot-swap Bays", "24× 3.5\" SATA/SAS hot-swap drive bays (front-access)"),
                    ("NVMe", "8× U.2 / M.2 NVMe SSD bays"),
                    ("Controllers", "Intel® VROC, optional SAS3 12Gb/s HBA add-on"),
                ],
            },
            {
                "tab": "specs", "name": "Networking", "accent": "blue", "order": 4,
                "rows": [
                    ("LAN", "4× 1GbE (Intel® i350-AM4 quad-port)"),
                    ("Management", "1× Dedicated IPMI/BMC LAN (ASPEED AST2600)"),
                    ("Optional", "AOC-based 10/25/100GbE via PCIe add-on cards"),
                ],
            },
            {
                "tab": "specs", "name": "Power & Environment", "accent": None, "order": 5,
                "rows": [
                    ("PSU", "2× 2000W Redundant, 80+ Titanium (96%+ efficiency)"),
                    ("AC Input", "200–240V AC, 50/60Hz"),
                    ("PSU Type", "Hot-swap, 1+1 redundant"),
                    ("Operating Temp", "10°C ~ 35°C"),
                    ("Humidity", "8% ~ 90% non-condensing"),
                    ("Compliance", "FCC, CE, RoHS, REACH"),
                ],
            },
        ]
    else:
        # Minimal placeholder spec sections for other products
        return [
            {
                "tab": "overview", "name": "Product Summary", "accent": None, "order": 0,
                "rows": [
                    ("Form Factor", PRODUCTS_SEED[product_id - 1]["model"]),
                    ("Category", PRODUCTS_SEED[product_id - 1]["category"]),
                    ("SKU", PRODUCTS_SEED[product_id - 1]["sku"]),
                ],
            },
            {
                "tab": "specs", "name": "Processor", "accent": "red", "order": 0,
                "rows": [
                    ("CPU", PRODUCTS_SEED[product_id - 1]["specs"][0]),
                ],
            },
            {
                "tab": "specs", "name": "Memory", "accent": "blue", "order": 1,
                "rows": [
                    ("Slots", PRODUCTS_SEED[product_id - 1]["specs"][1]),
                    ("Max Capacity", PRODUCTS_SEED[product_id - 1]["specs"][2]),
                ],
            },
        ]


PARTS_SEED = {
    1: [
        ("CSE-731A-R2K",   "4U Tower/Rackmount Chassis — Black powder coat, 24× 3.5\" hot-swap bays", True),
        ("X13DAI-N",       "Motherboard, Dual LGA-4677, Intel® C741, 32× DDR5 DIMM (pre-installed)", True),
        ("PWS-2K04A-1R",   "2000W Redundant Power Supply, 80+ Titanium, hot-swap (×2)", True),
        ("FAN-0225L4",     "80mm System Fan, 7000RPM, low-noise (×4)", True),
        ("MCP-220-00133",  "3.5\" Hot-swap Drive Tray, SATA/SAS, black (×24)", True),
        ("MCP-290-00057",  "Rack Mount Rail Kit, 1U–4U adjustable", True),
        ("CBL-PWSX-0696",  "Power Cable C19-C20, 2m (×2)", True),
        ("DOC-0137",       "Quick Start Guide (printed)", True),
    ]
}

DOWNLOADS_SEED = {
    1: [
        {
            "section": "Firmware Downloads",
            "title": "BIOS Downloads",
            "description": (
                "Click this button to download the latest BIOS firmware for this product. "
                "If you are looking for an older revision BIOS, please contact our technical support."
            ),
            "version": "v3.5b",
            "release_date": "Nov 2024",
            "size": "32.4 MB",
            "icon_type": "red",
            "download_url": "#bios-download",
            "order": 0,
        },
        {
            "section": "Firmware Downloads",
            "title": "BMC Firmware Downloads",
            "description": (
                "Click this button to download the latest BMC Firmware for this product. "
                "If you are looking for an older BMC revision, please contact our technical support."
            ),
            "version": "v2.1.0",
            "release_date": "Oct 2024",
            "size": None,
            "icon_type": "red",
            "download_url": "#bmc-download",
            "order": 1,
        },
        {
            "section": "Drivers & Utilities",
            "title": "Drivers & Utilities",
            "description": (
                "To install a driver/utility, please select your Operating System and Device Type below. "
                "For OS support, refer to OS Compatibility & Certification."
            ),
            "version": None,
            "release_date": None,
            "size": None,
            "icon_type": "blue",
            "download_url": "#drivers",
            "order": 2,
        },
        {
            "section": "FAQs & Support",
            "title": "Motherboard-related FAQs",
            "description": "Check out FAQs related to X13DAI-N motherboard.",
            "version": None,
            "release_date": None,
            "size": None,
            "icon_type": "navy",
            "download_url": "#mb-faq",
            "order": 3,
        },
        {
            "section": "FAQs & Support",
            "title": "SYS-731A-I Specific FAQs",
            "description": (
                "Check out FAQs related to SYS-731A-I full product family or search for FAQs regarding SYS-731A-I."
            ),
            "version": None,
            "release_date": None,
            "size": None,
            "icon_type": "navy",
            "download_url": "#product-faq",
            "order": 4,
        },
        {
            "section": "Documentation",
            "title": "User's Manuals",
            "description": "Download the latest user manuals for SYS-731A-I.",
            "version": "4.0a",
            "release_date": None,
            "size": "312 pages",
            "icon_type": "red",
            "download_url": "#user-manual",
            "order": 5,
        },
        {
            "section": "Documentation",
            "title": "Quick References",
            "description": "Download the latest Quick References for SYS-731A-I.",
            "version": "4.00",
            "release_date": None,
            "size": "24 pages",
            "icon_type": "blue",
            "download_url": "#quick-ref",
            "order": 6,
        },
        {
            "section": "Documentation",
            "title": "Product Specifications",
            "description": "Download the latest Product Specifications datasheet for SYS-731A-I.",
            "version": None,
            "release_date": "Q4 2024",
            "size": None,
            "icon_type": "navy",
            "download_url": "#spec-datasheet",
            "order": 7,
        },
        {
            "section": "Documentation",
            "title": "OS Compatibility & Certification",
            "description": "Download relevant Operating System information for SYS-731A-I.",
            "version": None,
            "release_date": None,
            "size": None,
            "icon_type": "blue",
            "download_url": "#os-compat",
            "order": 8,
        },
    ]
}


# ---------------------------------------------------------------------------
# Seed runner
# ---------------------------------------------------------------------------

def run():
    db = SessionLocal()
    try:
        # Wipe existing rows (order matters for FK constraints)
        db.query(SpecRow).delete()
        db.query(SpecSection).delete()
        db.query(Part).delete()
        db.query(Download).delete()
        db.query(ProductSpec).delete()
        db.query(Product).delete()
        db.commit()

        for p in PRODUCTS_SEED:
            product = Product(
                id=p["id"],
                title=p["title"],
                model=p["model"],
                category=p["category"],
                description=p["description"],
                image_url=p.get("image_url"),
                side_image_url=p.get("side_image_url"),
                top_image_url=p.get("top_image_url"),
                internal_image_url=p.get("internal_image_url"),
                io_image_url=p.get("io_image_url"),
                badge=p.get("badge"),
                featured=p.get("featured", False),
                eyebrow=p.get("eyebrow"),
                subtitle=p.get("subtitle"),
                sku=p.get("sku"),
                mpn=p.get("mpn"),
                ean=p.get("ean"),
            )
            db.add(product)
            db.flush()  # get the id assigned

            # spec chips
            for idx, spec_label in enumerate(p["specs"]):
                db.add(ProductSpec(
                    product_id=product.id,
                    label=spec_label,
                    sort_order=idx
                ))

            # spec sections
            for sec_data in _spec_sections_for(product.id):
                section = SpecSection(
                    product_id=product.id,
                    tab_name=sec_data["tab"],
                    section_name=sec_data["name"],
                    color_accent=sec_data.get("accent"),
                    sort_order=sec_data.get("order", 0),
                )
                db.add(section)
                db.flush()
                for row_idx, (lbl, val) in enumerate(sec_data["rows"]):
                    db.add(SpecRow(
                        section_id=section.id,
                        label=lbl,
                        value=val,
                        sort_order=row_idx
                    ))

            # parts (only product 1 has full parts list)
            parts = PARTS_SEED.get(product.id, [])
            for i, (pn, desc, inc) in enumerate(parts):
                db.add(Part(
                    product_id=product.id,
                    part_number=pn,
                    description=desc,
                    included=inc,
                    sort_order=i
                ))

            # downloads (only product 1 has full downloads list)
            downloads = DOWNLOADS_SEED.get(product.id, [])
            for dl in downloads:
                db.add(Download(
                    product_id=product.id,
                    section=dl["section"],
                    title=dl["title"],
                    description=dl["description"],
                    version=dl.get("version"),
                    is_visible=dl.get("is_visible", True),
                    release_date=dl.get("release_date"),
                    size=dl.get("size"),
                    icon_type=dl.get("icon_type"),
                    download_url=dl.get("download_url"),
                    sort_order=dl.get("order", 0),
                ))

        db.commit()
        print("Database seeded successfully.")
    except Exception as e:
        db.rollback()
        raise e
    finally:
        db.close()


if __name__ == "__main__":
    run()
