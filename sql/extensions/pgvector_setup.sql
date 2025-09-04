-- pgvector Extension Setup
-- This file contains SQL functions for installing and testing pgvector extension

-- Function to install pgvector extension
CREATE OR REPLACE FUNCTION install_pgvector_extension()
RETURNS TEXT AS $$
BEGIN
  -- Check if extension is already installed
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') THEN
    RETURN 'Extension already installed';
  END IF;
  
  -- Install the extension
  CREATE EXTENSION IF NOT EXISTS vector;
  
  RETURN 'Extension installed successfully';
EXCEPTION
  WHEN OTHERS THEN
    RETURN 'Error installing extension: ' || SQLERRM;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to check if extension is available
CREATE OR REPLACE FUNCTION check_extension_available(extension_name TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM pg_available_extensions 
    WHERE name = extension_name
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to check if extension is installed
CREATE OR REPLACE FUNCTION check_extension_installed(ext_name TEXT)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM pg_extension 
    WHERE extname = ext_name
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to test vector creation
CREATE OR REPLACE FUNCTION test_vector_creation(vector_input TEXT)
RETURNS TEXT AS $$
DECLARE
  test_vector vector;
BEGIN
  -- Parse the input as a vector
  test_vector := vector_input::vector;
  
  -- Return success message with vector dimensions
  RETURN 'Vector created successfully with ' || vector_dims(test_vector) || ' dimensions';
EXCEPTION
  WHEN OTHERS THEN
    RETURN 'Error creating vector: ' || SQLERRM;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to validate vector dimensions
CREATE OR REPLACE FUNCTION validate_vector_dimension(
  vector_input TEXT, 
  expected_dimension INTEGER
)
RETURNS BOOLEAN AS $$
DECLARE
  test_vector vector;
  actual_dimension INTEGER;
BEGIN
  test_vector := vector_input::vector;
  actual_dimension := vector_dims(test_vector);
  
  RETURN actual_dimension = expected_dimension;
EXCEPTION
  WHEN OTHERS THEN
    RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to calculate cosine similarity
CREATE OR REPLACE FUNCTION calculate_cosine_similarity(vec1 TEXT, vec2 TEXT)
RETURNS FLOAT AS $$
DECLARE
  vector1 vector;
  vector2 vector;
BEGIN
  vector1 := vec1::vector;
  vector2 := vec2::vector;
  
  -- Calculate cosine similarity using vector operators
  RETURN 1 - (vector1 <=> vector2);
EXCEPTION
  WHEN OTHERS THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to test vector performance
CREATE OR REPLACE FUNCTION test_vector_performance(
  vector_count INTEGER, 
  dimension INTEGER
)
RETURNS TEXT AS $$
DECLARE
  start_time TIMESTAMP;
  end_time TIMESTAMP;
  test_vector vector;
  i INTEGER;
BEGIN
  start_time := clock_timestamp();
  
  -- Create and test multiple vectors
  FOR i IN 1..vector_count LOOP
    -- Create a test vector filled with random values
    test_vector := array_to_string(
      ARRAY(SELECT random() FROM generate_series(1, dimension)), 
      ','
    )::vector;
  END LOOP;
  
  end_time := clock_timestamp();
  
  RETURN 'Created ' || vector_count || ' vectors of ' || dimension || 
         ' dimensions in ' || EXTRACT(EPOCH FROM (end_time - start_time)) || ' seconds';
EXCEPTION
  WHEN OTHERS THEN
    RETURN 'Performance test failed: ' || SQLERRM;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to create all vector helper functions (for extension manager)
CREATE OR REPLACE FUNCTION create_vector_helper_functions()
RETURNS TEXT AS $$
BEGIN
  -- All the functions above are already created by this script
  -- This function serves as a confirmation that helpers are available
  RETURN 'Vector helper functions are available';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permissions to authenticated users
GRANT EXECUTE ON FUNCTION install_pgvector_extension() TO authenticated;
GRANT EXECUTE ON FUNCTION check_extension_available(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION check_extension_installed(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION test_vector_creation(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION validate_vector_dimension(TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION calculate_cosine_similarity(TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION test_vector_performance(INTEGER, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION create_vector_helper_functions() TO authenticated;

-- Grant execute permissions to anonymous users (for testing during development)
GRANT EXECUTE ON FUNCTION install_pgvector_extension() TO anon;
GRANT EXECUTE ON FUNCTION check_extension_available(TEXT) TO anon;
GRANT EXECUTE ON FUNCTION check_extension_installed(TEXT) TO anon;
GRANT EXECUTE ON FUNCTION test_vector_creation(TEXT) TO anon;
GRANT EXECUTE ON FUNCTION validate_vector_dimension(TEXT, INTEGER) TO anon;
GRANT EXECUTE ON FUNCTION calculate_cosine_similarity(TEXT, TEXT) TO anon;
GRANT EXECUTE ON FUNCTION test_vector_performance(INTEGER, INTEGER) TO anon;
GRANT EXECUTE ON FUNCTION create_vector_helper_functions() TO anon;