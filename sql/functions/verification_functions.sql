-- Database Verification Helper Functions
-- These functions support the database integrity verification script

-- Get average rating across all fragrances
CREATE OR REPLACE FUNCTION get_average_rating()
RETURNS NUMERIC AS $$
BEGIN
    RETURN (
        SELECT AVG(rating)
        FROM fragrances 
        WHERE rating IS NOT NULL AND rating > 0
    );
END;
$$ LANGUAGE plpgsql;

-- Get top brands by fragrance count
CREATE OR REPLACE FUNCTION get_top_brands_by_fragrance_count(limit_count INTEGER DEFAULT 5)
RETURNS TABLE(
    brand_name TEXT,
    fragrance_count BIGINT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        b.name as brand_name,
        COUNT(f.id) as fragrance_count
    FROM brands b
    LEFT JOIN fragrances f ON b.id = f.brand_id
    GROUP BY b.id, b.name
    ORDER BY COUNT(f.id) DESC
    LIMIT limit_count;
END;
$$ LANGUAGE plpgsql;

-- Get installed extensions
CREATE OR REPLACE FUNCTION get_installed_extensions()
RETURNS TABLE(
    name TEXT,
    version TEXT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        extname::TEXT as name,
        extversion::TEXT as version
    FROM pg_extension;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Get table information
CREATE OR REPLACE FUNCTION get_table_info()
RETURNS TABLE(
    table_name TEXT,
    column_count INTEGER
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        t.table_name::TEXT,
        COUNT(c.column_name)::INTEGER as column_count
    FROM information_schema.tables t
    LEFT JOIN information_schema.columns c ON t.table_name = c.table_name
    WHERE t.table_schema = 'public'
    AND t.table_type = 'BASE TABLE'
    GROUP BY t.table_name
    ORDER BY t.table_name;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Test function for database connectivity
CREATE OR REPLACE FUNCTION test_database_connection()
RETURNS TEXT AS $$
BEGIN
    RETURN 'Database connection successful at ' || NOW()::TEXT;
END;
$$ LANGUAGE plpgsql;