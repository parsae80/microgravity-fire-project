"""Run with: python examples/basic_usage.py after pip install -e ."""
from scientific_tools import (
    calculate_d2_burning_time, calculate_d2_diameter,
    calculate_partial_o2, classify_gravity, compare_atmospheres,
    convert_pressure, normalize_oxygen, validate_conditions,
)

if __name__ == "__main__":
    for item in [
        convert_pressure(14.6959, "PSI", "kPa"),
        normalize_oxygen(21, "percent"),
        calculate_partial_o2(0.21, 101.325, "ambient"),
        classify_gravity(1e-6),
        compare_atmospheres(
            {"oxygen_fraction": 0.21, "total_pressure_kpa": 101.325},
            {"oxygen_fraction": 0.30, "total_pressure_kpa": 70.0},
        ),
        calculate_d2_burning_time(1.0, 0.5),
        calculate_d2_diameter(1.0, 0.5, 1.0),
        validate_conditions(
            oxygen_fraction=0.21, oxygen_location="ambient",
            total_pressure=101.325, pressure_unit="kPa", gravity_g=1e-6,
        ),
    ]:
        print(item.to_dict())
