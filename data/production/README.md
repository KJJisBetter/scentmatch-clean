# Production Data Directory

This directory contains the final, processed datasets ready for database import.

## Generated Files (from hybrid pipeline)

### fragrances_kaggle_processed.json
- **Source:** Filtered from `../kaggle/fra_cleaned.csv` (24K → 2K)
- **Count:** ~2,000 highest-priority fragrances
- **Criteria:** Rating >3.5, Reviews >100, Brand priority weighting
- **Structure:** Cleaned and normalized for database import

### brands_kaggle_processed.json  
- **Source:** Extracted from processed fragrance data
- **Count:** ~50-80 major brands
- **Coverage:** All luxury + premium + popular brands represented
- **Structure:** Ready for database import with fragrance counts

## Import Process

1. Run `../hybrid-pipeline/scripts/01_kaggle_processor.py` to generate these files
2. Use database import scripts to load into Supabase
3. Monitor auto-embedding pipeline for vector generation
4. Verify search results show popular fragrances first

## Quality Assurance

- All fragrances have valid ratings and review counts
- Popular classics (Sauvage, Bleu de Chanel) prioritized to appear first
- Complete luxury brand coverage (Dior, Chanel, Tom Ford)
- Clean data structure ready for production use