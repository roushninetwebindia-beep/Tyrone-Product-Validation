"""
setup_db.py — Automated database setup script
Creates the MySQL database if it doesn't exist
"""

import pymysql
from pymysql.err import DatabaseError

def create_database():
    """Create the tyrone_product_validation database if it doesn't exist"""
    
    try:
        # Connect to MySQL server (without specifying a database)
        connection = pymysql.connect(
            host='localhost',
            user='root',
            password='',  # No password
            charset='utf8mb4',
            cursorclass=pymysql.cursors.DictCursor
        )
        
        print("✓ Connected to MySQL")
        
        try:
            with connection.cursor() as cursor:
                # Create database if not exists
                cursor.execute("CREATE DATABASE IF NOT EXISTS tyrone_product_validation")
                connection.commit()
                print("✓ Database 'tyrone_product_validation' created (or already exists)")
        
        finally:
            connection.close()
            print("✓ Connection closed")
    
    except pymysql.err.OperationalError as e:
        print(f"✗ Error: {e}")
        print("\nMake sure MySQL is running!")
        print("On Windows: Start MySQL from Services or run: mysql.server start")
        return False
    
    except Exception as e:
        print(f"✗ Unexpected error: {e}")
        return False
    
    return True


if __name__ == "__main__":
    print("🔧 Tyrone Validation - Database Setup")
    print("=" * 50)
    
    if create_database():
        print("\n✅ Database setup complete!")
        print("You can now run: uvicorn main:app --reload --port 8000")
    else:
        print("\n❌ Database setup failed")
        exit(1)
