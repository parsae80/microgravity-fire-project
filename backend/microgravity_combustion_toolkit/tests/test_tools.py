"""Numerical, input-validation, serialization and scientific-scope regression tests."""
import json
import math

import pytest

from scientific_tools import (
    calculate_d2_burning_time,
    calculate_d2_diameter,
    calculate_partial_o2,
    classify_gravity,
    compare_atmospheres,
    convert_pressure,
    normalize_oxygen,
    validate_conditions,
)
from scientific_tools.models import ScientificResult


def assert_success(result):
    assert isinstance(result, ScientificResult)
    assert result.status == "success", result.errors
    assert result.model_scope
    return result.result


def assert_error(result):
    assert result.status == "error"
    assert result.errors
    return result.errors


@pytest.mark.parametrize("value,src,dst,expected", [
    (1, "ATM", "kPa", 101.325),
    (101325, "Pa", "kPa", 101.325),
    (1, "bar", "KPA", 100),
    (1, "PSI", "kPa", 6.894757293168361),
    (0, "psi", "atm", 0),
    (101.325, "kpa", "atm", 1),
])
def test_pressure_conversion(value, src, dst, expected):
    got = assert_success(convert_pressure(value, src, dst))
    assert got["value"] == pytest.approx(expected)


@pytest.mark.parametrize("bad", [-1, float("nan"), float("inf"), float("-inf"), True, None, "100", object()])
def test_pressure_invalid_values(bad):
    assert_error(convert_pressure(bad, "psi", "kpa"))


@pytest.mark.parametrize("units", ["kPa", "KPA", "kpa", "kPa "])
def test_pressure_unit_normalization(units):
    assert_success(convert_pressure(10, units, "PSI"))


@pytest.mark.parametrize("units", ["kPas", None, 12, ""])
def test_pressure_bad_units(units):
    assert_error(convert_pressure(1, units, "atm"))


def test_pressure_roundtrip():
    a = assert_success(convert_pressure(40.25, "psi", "kpa"))["value"]
    b = assert_success(convert_pressure(a, "kpa", "psi"))["value"]
    assert b == pytest.approx(40.25)


@pytest.mark.parametrize("number,unit,expected", [(21,"percent",0.21), (0.21,"fraction",0.21),
                                                    (0,"percent",0), (100,"percent",1),
                                                    (1,"fraction",1), (0,"fraction",0)])
def test_oxygen_normalize(number, unit, expected):
    assert assert_success(normalize_oxygen(number, unit))["oxygen_fraction"] == pytest.approx(expected)


@pytest.mark.parametrize("number,unit", [(101,"percent"),(-1,"percent"),(1.01,"fraction"),
                                          (21,"fraction"),(0.5,"volume_percent"),(1,None),
                                          (float("nan"),"percent"),(True,"percent")])
def test_oxygen_reject(number, unit):
    assert_error(normalize_oxygen(number, unit))


def test_partial_o2():
    out = assert_success(calculate_partial_o2(0.21,101.325,"ambient"))
    assert out["partial_pressure_kpa"] == pytest.approx(21.27825)
    assert out["partial_pressure_psi"] == pytest.approx(3.0861492428578243)


@pytest.mark.parametrize("x,p,loc", [(2,101,"ambient"), (-0.1,100,"ambient"),
                                      (0.2,-1,"ambient"),(float("nan"),100,"ambient"),
                                      (0.2,float("inf"),"ambient"),(0.2,100,""),
                                      (0.2,100,object()),(True,100,"ambient")])
def test_partial_o2_invalid(x,p,loc):
    assert_error(calculate_partial_o2(x,p,loc))


def test_partial_o2_vacuum_is_not_fire_prediction():
    r = calculate_partial_o2(0.21, 0, "ambient")
    assert_success(r)
    assert r.result["partial_pressure_kpa"] == 0
    assert "vacuum" in " ".join(r.warnings).lower()
    assert "flammability" in " ".join(r.limitations).lower()


@pytest.mark.parametrize("g,category", [(None,"unknown"),(0,"microgravity"),
                                      (1e-6,"microgravity"), (1e-3,"microgravity"),
                                      (0.005,"unsupported_partial_gravity"),
                                      (0.05,"unsupported_partial_gravity"),
                                      (0.165,"unsupported_partial_gravity"),
                                      (0.95,"earth_like"),(1.0,"earth_like"),
                                      (1.05,"earth_like"),(1.06,"outside_supported_range")])
def test_gravity_regime(g,category):
    out = assert_success(classify_gravity(g))
    assert out["classification"] == category
    assert out["combustion_prediction_supported"] is False


@pytest.mark.parametrize("bad", [-1, float("nan"), float("inf"), True, "0.1"])
def test_gravity_reject(bad):
    assert_error(classify_gravity(bad))


def test_gravity_configurable_operational_threshold():
    assert assert_success(classify_gravity(0.0005, microgravity_max_g=0.0001))["classification"] == "unsupported_partial_gravity"
    assert_error(classify_gravity(0.0001, microgravity_max_g=-1))


def test_atmosphere_comparison():
    out = assert_success(compare_atmospheres(
        {"oxygen_fraction":0.21,"total_pressure_kpa":100},
        {"oxygen_fraction":0.30,"total_pressure_kpa":70}))
    assert out["partial_o2_kpa"]["difference"] == pytest.approx(0)
    assert out["fire_risk_ranking"] is None


@pytest.mark.parametrize("bad", [
    {"oxygen_fraction":float("nan"),"total_pressure_kpa":100},
    {"oxygen_fraction":0.21,"total_pressure_kpa":float("inf")},
    {"oxygen_fraction":1.1,"total_pressure_kpa":100},
    {"oxygen_fraction":True,"total_pressure_kpa":100},
    {"oxygen_fraction":0.21,"total_pressure_kpa":-10},
    {"oxygen_fraction":0.21},
    [],
])
def test_atmosphere_bad_data(bad):
    assert_error(compare_atmospheres(bad, {"oxygen_fraction":0.21,"total_pressure_kpa":101.325}))


def test_d2_lifetime_endpoint_and_diameter():
    assert assert_success(calculate_d2_burning_time(1,0.5))["burning_time_s"] == pytest.approx(2)
    out = assert_success(calculate_d2_burning_time(1,0.5,endpoint_diameter_mm=0.5))
    assert out["burning_time_s"] == pytest.approx(1.5)
    assert out["is_measured_extinction_time"] is False
    assert assert_success(calculate_d2_diameter(1,0.5,1))["diameter_mm"] == pytest.approx(math.sqrt(0.5))
    assert assert_success(calculate_d2_diameter(1,0.5,3))["diameter_mm"] == 0


@pytest.mark.parametrize("d,k,end", [(-1,0.1,0), (0,1,0), (1,0,0), (1,-1,0),
                                       (1,1,1.01), (1,1,-0.1), (1,1,float("nan")),
                                       (1,float("inf"),0), (1,True,0)])
def test_d2_reject_bad_inputs(d,k,end):
    assert_error(calculate_d2_burning_time(d,k,endpoint_diameter_mm=end))


def test_d2_overflow_safely_rejected():
    assert_error(calculate_d2_burning_time(1e308, 1e-308))
    assert_error(calculate_d2_diameter(1e308, 1e-308, 0.1))


@pytest.mark.parametrize("t", [-1, float("nan"), float("inf"), True])
def test_d2_reject_invalid_time(t):
    assert_error(calculate_d2_diameter(1, 0.5, t))


def test_validation_returns_valid_true():
    out = assert_success(validate_conditions(
        oxygen_fraction=0.21, oxygen_location="ambient", total_pressure=101.325,
        pressure_unit="kPa", gravity_g=1e-6, fuel_name="n-decane",
        ambient_temperature_k=298.15, flow_velocity_m_s=0.01,
        require_oxygen=True, require_pressure=True))
    assert out["valid"] is True
    assert out["ready_for_partial_o2"] is True


@pytest.mark.parametrize("field,value", [
    ("oxygen_fraction",1.1), ("gravity_g",-0.01), ("total_pressure",-1),
    ("fuel_name",3), ("ambient_temperature_k",0), ("flow_velocity_m_s",-0.1),
    ("require_oxygen",1), ("require_pressure","no"),
])
def test_validation_rejects_fields(field,value):
    kwargs = {field:value}
    if field == "oxygen_fraction":
        kwargs["oxygen_location"] = "ambient"
    if field == "total_pressure":
        kwargs["pressure_unit"] = "kPa"
    assert_error(validate_conditions(**kwargs))


def test_validation_required_flags_and_context():
    assert_error(validate_conditions(require_oxygen=True))
    assert_error(validate_conditions(require_pressure=True))
    assert_error(validate_conditions(oxygen_fraction=0.21))
    assert_error(validate_conditions(total_pressure=101.325))
    assert assert_success(validate_conditions())["valid"] is True
    assert assert_success(validate_conditions())["ready_for_partial_o2"] is False


def test_to_dict_json_roundtrip():
    result = calculate_d2_burning_time(1, 0.5)
    obj = result.to_dict()
    assert json.loads(json.dumps(obj, allow_nan=False))["status"] == "success"
    assert "warnings" in obj
    assert "model_scope" in obj


def test_invalid_inputs_are_json_serializable():
    for result in [convert_pressure(float("nan"), "psi", "kPa"),
                   normalize_oxygen(object(), "fraction"),
                   classify_gravity(float("inf"))]:
        assert result.status == "error"
        json.dumps(result.to_dict(), allow_nan=False)


def test_very_large_integer_rejected_instead_of_raising():
    assert_error(convert_pressure(10**10000, "Pa", "atm"))


def test_all_tools_error_instead_of_raising_for_bad_numerics():
    for result in [
        convert_pressure(object(), "atm", "kpa"),
        normalize_oxygen(object(), "percent"),
        calculate_partial_o2(object(), object()),
        classify_gravity(object()),
        compare_atmospheres({"oxygen_fraction":object(), "total_pressure_kpa":10},
                            {"oxygen_fraction":0.21, "total_pressure_kpa":101}),
        calculate_d2_burning_time(object(), 1),
        calculate_d2_diameter(object(),1,1),
        validate_conditions(gravity_g=object()),
    ]:
        assert_error(result)
