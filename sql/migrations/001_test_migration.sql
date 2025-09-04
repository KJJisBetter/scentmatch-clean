-- Test Migration 001
-- This is a test migration to verify the migration system works

-- Create a simple test table (this would typically fail in production)
-- This is just to test the migration loading system
CREATE TABLE IF NOT EXISTS migration_test (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Insert a test record
INSERT INTO migration_test (name) VALUES ('Test migration executed');

-- Create an index
CREATE INDEX IF NOT EXISTS idx_migration_test_created_at ON migration_test(created_at);