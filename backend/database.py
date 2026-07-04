"""
database.py — SQLAlchemy engine, session factory, and Base for all models.
Connects to MySQL database for production use.
"""
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase

# MySQL Connection String
# Format: mysql+pymysql://username:password@localhost/database_name
DATABASE_URL = "mysql+pymysql://root:@localhost/tyrone_product_validation"

engine = create_engine(
    DATABASE_URL,
    echo=False,
    pool_pre_ping=True,  # Verify connections before using them
)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


# Dependency injected into every route that needs a DB session
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_product_image_url_column():
    """Add optional products image columns for existing MySQL databases."""
    from sqlalchemy import text
    
    if engine.dialect.name != "mysql":
        return

    with engine.begin() as conn:
        # Get existing columns
        result = conn.exec_driver_sql(
            "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='products' AND TABLE_SCHEMA=DATABASE()"
        ).fetchall()
        column_names = {row[0] for row in result}
        
        # Add missing image columns
        for column_name in ["image_url", "side_image_url", "top_image_url", "internal_image_url", "io_image_url"]:
            if column_name not in column_names:
                conn.exec_driver_sql(f"ALTER TABLE products ADD COLUMN {column_name} VARCHAR(500)")


def ensure_download_visibility_column():
    """Add download visibility flag for existing MySQL databases."""
    if engine.dialect.name != "mysql":
        return

    with engine.begin() as conn:
        result = conn.exec_driver_sql(
            "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME='downloads' AND TABLE_SCHEMA=DATABASE()"
        ).fetchall()
        column_names = {row[0] for row in result}

        if "is_visible" not in column_names:
            conn.exec_driver_sql("ALTER TABLE downloads ADD COLUMN is_visible BOOLEAN NOT NULL DEFAULT TRUE")
