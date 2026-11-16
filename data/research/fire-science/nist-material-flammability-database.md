---
title: "The NIST Material Flammability Database (Leventon, Bruns & Heck, NIST poster)"
url: https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=956810
document_id: nist-material-flammability-database-poster
source: National Institute of Standards and Technology, Fire Research Division (with St. Mary's University, San Antonio)
kind: fire_science_literature
---

<!-- Poster text from the NIST PDF (pub_id=956810), regrouped by poster panel. No content was added. -->

# The NIST Material Flammability Database

Authors: I.T. Leventon (NIST, technical point of contact), M.C. Bruns (St. Mary's University, San Antonio), M.V. Heck (NIST).

## Database origins

Initially proposed at ACS in 2016, the NIST Fire Research Division is developing a database to maintain the tools (experimental and analytical) needed to enable quantitative prediction of material flammability behavior (e.g., ignition, steady burning, and fire growth). This framework offers:

- Experimental measurements for a large variety of materials collected across a range of length scales (multiple test apparatus).
- Material properties relevant to fire modeling are determined (i.e., calibrated) through automated analysis of these mg-scale and g-scale measurements.
- Calibrated properties can be used as model inputs in simulations of fire behavior conducted in the Fire Dynamics Simulator (FDS).
- FDS predictions of burning behavior are then validated versus measurement data collected from a unique series of bench- and full-scale experiments (burning rate, flame spread, fire growth).

The NIST Material Flammability Database has evolved to include new classes of measurement data, a growing library of automated tools for property calibration, and an ever-increasing set of target materials.

## Material property measurements: trusted measurement data

- Traceable calibrations and measurement data
- Digitally archived, version controlled
- Comprehensive, freely available dataset: multiple instruments allow for property calibration to unique datasets
- Detailed metadata: manufacturer, distributor, trade name, common name, sample images, and material description (e.g., thermoset, thermoplastic, or vegetative fuel)

Multi-step data review: automated and manual data quality review (repeatability statistics, outlier identification, uncertainty quantification).

## Current suite of experimental tools

- Milligram-scale tools: Thermogravimetric Analysis (TGA); Differential Scanning Calorimetry (DSC); Microscale Combustion Calorimetry (MCC).
- Bench-scale tools: Cone Calorimeter; NIST Gasification Apparatus (apparatus design based on FM 4910); Gier Dunkle reflectometer.
- Composition / evolved gas analysis (listed under future applications): Gas Chromatography Mass Spectrometry (GC-MS); Fourier Transform Infrared Spectroscopy (FTIR); Gel Permeation Chromatography; Organic Elemental Analysis (CHNS/O).

## Automated analysis tools

Open source, freely available tools developed for property calibration:

- Accurate: parameters predict data
- Realistic: values agree with physics
- Efficient: fast parameter evaluation (property determination in seconds)
- Robust: can handle complex behavior (e.g., multi-step decomposition)
- Stable: values do not vary

Archived, version-controlled property sets with demonstrated accuracy (verification: calibrated model fits vs. simulated data of known kinetics and thermodynamics; validation: model fits vs. experimental TGA, MCC and DSC data).

## Material property values (comprehensive pyrolysis modeling)

- Reaction mechanism and kinetics (A, E, ν, n)
- Heat capacities and heats of reaction (cp, hrxn)
- Heat(s) of combustion (ΔHc,tot and ΔHc,i)
- Heat transfer: conductivity (k), radiation absorption (α), emissivity (ε)

Engineering calculations (burning response to known heating): ignition time (t_ign); ignition temperature (T_ign); time-resolved, steady, or peak mass loss rate and heat release rate per unit area (MLRPUA, HRRPUA).

## Fire model validation

### Intermediate scale flame spread

Peak fire size during burning of 0.5 m tall, 0.2 m wide samples in an enclosure 1.2 m wide and 1.8 m tall, with a well-characterized ignition source that is repeatable between upward (+90°), downward (−90°) and horizontal (0°) flame spread. Measurements show the impact of sample variability, deformation, and melt pool formation (and pool burning) on measured fire development.

### Large scale fire growth (parallel panel test)

Samples 2.44 m high, 0.60 m wide, 0.006 to 0.05 m thick, ignited by a 65 kW propane burner (0.60 m long, 0.30 m wide, 0.30 m high) at the base of the assembly. Representative peak heat release rates of the selected materials range from 120 kW to 2800 kW (labels shown: 120, 200, 300, 500, 1500, 2010 and 2800 kW). Figures show spatially resolved flame heat flux during steady flaming, time-resolved fire growth rate (HRR), and centerline flame heat flux during upward flame spread.

Experiments are conducted (and are ongoing) to provide a comprehensive set of validation data for computational fluid dynamics (CFD) simulations of fire growth due to flame spread over the surface of combustible solids. Final datasets are archived in the searchable, freely available NIST Fire Calorimetry Database (https://www.nist.gov/el/fcd, DOI https://doi.org/10.18434/mds2-2314).

Controlling mechanisms of fire growth and global quantities characterizing fire behavior and development are measured:

- Time-resolved sample mass loss rate (MLR) and heat release rate (HRR)
- Soot and gaseous species production (CO and CO2)
- Total flame-to-wall heat flux (kW/m²) and flame heat transfer mechanism (radiation vs. total)
- Ignition time (s) and fire growth rate in response to well-characterized ignition sources
- Peak heat release rate (kW), total heat released (MJ)
- Radiative heat flux at a distance (kW/m²)
- Heat of combustion (kJ/g); species yields (g/g)

18 combustible solids were tested, with a wide range of chemical compositions (synthetic polymers, natural wood-based materials, copolymers and composites, electrical cable, porous polymer foams, vegetative fuels) and burning behaviors (varied ignitability, charring/non-charring, varied sooting propensity, deformation such as melt flow). Samples of nominally the same material were also tested with varying thicknesses and densities.

## Applications

The tools have been applied to quantify the impact of material composition on ignitability and fire growth (materials found in nuclear power plants) and how differences in vegetative fuel decomposition affect CFD simulations of wildfire spread. Current applications include:

1. Calibration and validation data provided to support the Measurement and Computation of Fire Phenomena Working Group (MaCFP, a global effort to advance fire modeling).
2. Development of automated scripts for thermal transport property determination from gasification data.
3. Standardization of experimental data sets and property formatting.
4. Continuous production of pyrolysis property sets (a living, growing database): characterizing additional fuels (e.g., vegetation) and fire behaviors (e.g., smoldering).
5. Quantifying and validating model sensitivity (fire growth rate) to measured variations in material properties and their measurement uncertainties.

## Future applications

1. Guided Uncertainty Reduction Utilities (GURU): informed collaboration between experimentalists and modelers; probability distributions for model parameters; propagating uncertainty through fire models with sensitivity analyses; comparing model prediction distributions to validation data; statistically informed model selection criteria; requirements for data set quality and completeness; minimum requirements for numerical pyrolysis models.
2. Incorporate additional NIST Fire Research Division tools into the Material Flammability Database.
3. Incorporate new contributors and users of data: fire protection engineers, researchers, product designers, fire modelers, materials companies, fire investigators.

## References listed on the poster

1. Bruns, M.C. and Leventon, I.T., "Design of a Material Flammability Property Database," ACS, 2016.
2. Leventon, I.T. et al., "Experimental Measurement of Material Flammability at the Micro-, Bench-, and Full-Scales for Fire Model Development," ASTM Symposium on Obtaining Data for Fire Models, 2021.
3. Bruns, M.C. and Leventon, I.T., "Automated fitting of thermogravimetric analysis data," Fire and Materials, 2021.
4. Bruns, M.C. and Leventon, I.T., "Automated Characterization of Pyrolysis Kinetics and Heats of Combustion of Flammable Materials," FAA Fire & Cabin Safety Research Conference, 2019.
5. Bruns, M.C. and Leventon, I.T., "Automated Characterization of Heat Capacities and Heats of Gasification of Combustion of Flammable Materials," FAA Fire & Cabin Safety Research Conference, 2022.
6. Bruns, M.C. and Leventon, I.T., "Automated Characterization of Thermal Conductivity of Flammable Materials," ACS, 2024.
7. Leventon, I.T., Heck, M.V., McGrattan, K.B., Bundy, M.F., and Davis, R.D., "The Impact of Material Composition on Ignitability and Fire Growth. Volume 1: Full-Scale Burning Behavior of Combustible Solids," NIST Technical Note 2282, 2024.
8. Leventon, I.T., Yang, J., Bruns, M.C., "Thermal Decomposition of vegetative fuels…," Fire Safety Journal, 2023.
9. MaCFP PMMA calibration data: https://github.com/MaCFP/matl-db/tree/master/PMMA/Calibration_Data/ (DOI https://doi.org/10.18434/mds2-2586)
10. https://doi.org/10.18434/mds2-2940
11. https://doi.org/10.18434/mds2-2812
12. Leventon, I.T., De Lannoye, K., Chernovsky, A., "Intermediate Scale Flame Spread tests for Fire Model Validation," NIST Technical Note (in preparation).
13. NIST Fire Calorimetry Database: https://doi.org/10.18434/mds2-2314

Acknowledgements: parts of this work were supported by the Office of Nuclear Regulatory Research of the US Nuclear Regulatory Commission (US NRC).
