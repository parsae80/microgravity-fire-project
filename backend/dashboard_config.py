"""Compatibility export for dashboard modules; config.py is the canonical source."""
from backend.config import (BASE_DIR, DATA_DIR, ARTIFACTS_DIR, PSI_TO_KPA, ATM_TO_KPA,
                            MICROGRAVITY_MAX_G, NORMAL_GRAVITY_MIN_G, MIN_ROWS_TO_TRAIN,
                            CONFORMAL_ALPHA, MAX_CV_SPLITS, THIN_AREA_DENSITY_KG_M2,
                            ATM_SCALES, SCALE_REALISM, MATERIAL_RELEVANCE,
                            DEFAULT_WEIGHTS, ENVELOPE_X_EDGES, ENVELOPE_P_EDGES_KPA,
                            HABITATS, Habitat)
