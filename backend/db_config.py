"""
Helpers for backend database configuration.

Supports local Linux MySQL socket auth for root-without-password setups,
while still working with standard TCP connection strings.
"""

from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import quote_plus

from app_config import load_local_env


#def detect_mysql_unix_socket() -> str | None:
  #  """Return the first common MySQL socket path that exists."""
  #  configured_socket = os.getenv("MYSQL_UNIX_SOCKET")
   # if configured_socket:
    #    return configured_socket

    #common_paths = (
     #   "/var/lib/mysql/mysql.sock",
      #  "/run/mysqld/mysqld.sock",
       # "/var/run/mysqld/mysqld.sock",
        #"/tmp/mysql.sock",
   # )
    #for socket_path in common_paths:
     #   if Path(socket_path).exists():
      #      return socket_path
    #return None


def detect_mysql_unix_socket() -> str | None:
    """Return the first accessible MySQL socket path."""
    configured_socket = os.getenv("MYSQL_UNIX_SOCKET")
    if configured_socket:
        return configured_socket

    common_paths = (
        "/run/mysqld/mysqld.sock",
        "/var/run/mysqld/mysqld.sock",
        "/var/lib/mysql/mysql.sock",
        "/tmp/mysql.sock",
    )

    for socket_path in common_paths:
        try:
            if Path(socket_path).exists():
                return socket_path
        except PermissionError:
            continue

    return None



def build_sqlalchemy_database_url() -> str:
    """Build a SQLAlchemy database URL from env or local defaults."""
    load_local_env()

    database_url = os.getenv("DATABASE_URL")
    if database_url:
        return database_url

    database_name = os.getenv("MYSQL_DATABASE", "tyrone_product_validation")
    username = os.getenv("MYSQL_USER", "root")
    password = os.getenv("MYSQL_PASSWORD", "")
    host = os.getenv("MYSQL_HOST", "localhost")

    # On Linux, MySQL root often uses unix_socket auth with no password.
    if os.name != "nt" and username == "root" and password == "":
        socket_path = detect_mysql_unix_socket()
        if socket_path:
            return (
                f"mysql+pymysql://{quote_plus(username)}:@localhost/"
                f"{quote_plus(database_name)}?unix_socket={quote_plus(socket_path)}"
            )

    return (
        f"mysql+pymysql://{quote_plus(username)}:{quote_plus(password)}@"
        f"{host}/{quote_plus(database_name)}"
    )


def build_pymysql_connect_kwargs(include_database: bool = False) -> dict[str, object]:
    """Build kwargs for direct PyMySQL connections."""
    load_local_env()

    kwargs: dict[str, object] = {
        "user": os.getenv("MYSQL_USER", "root"),
        "password": os.getenv("MYSQL_PASSWORD", ""),
        "charset": "utf8mb4",
    }

    database_name = os.getenv("MYSQL_DATABASE", "tyrone_product_validation")
    host = os.getenv("MYSQL_HOST", "localhost")
    socket_path = detect_mysql_unix_socket()

    if os.name != "nt" and kwargs["user"] == "root" and kwargs["password"] == "" and socket_path:
        kwargs["unix_socket"] = socket_path
    else:
        kwargs["host"] = host

    if include_database:
        kwargs["database"] = database_name

    return kwargs
