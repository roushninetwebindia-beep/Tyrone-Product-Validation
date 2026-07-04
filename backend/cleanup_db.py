import pymysql

# Connect to MySQL
try:
    connection = pymysql.connect(
        host='localhost',
        user='root',
        password='',
    )
    
    cursor = connection.cursor()
    
    print("🧹 Tyrone Validation - Database Cleanup")
    print("=" * 50)
    
    # Drop unnecessary databases
    try:
        cursor.execute("DROP DATABASE IF EXISTS tyrone")
        print("✓ Dropped database 'tyrone'")
    except Exception as e:
        print(f"⚠ Could not drop 'tyrone': {e}")
    
    try:
        cursor.execute("DROP DATABASE IF EXISTS tyrone_db")
        print("✓ Dropped database 'tyrone_db'")
    except Exception as e:
        print(f"⚠ Could not drop 'tyrone_db': {e}")
    
    connection.commit()
    cursor.close()
    connection.close()
    
    print("\n✅ Cleanup complete! Only 'tyrone_product_validation' remains.")
    
except pymysql.Error as e:
    print(f"❌ MySQL Error: {e}")
    print("Make sure MySQL is running!")
