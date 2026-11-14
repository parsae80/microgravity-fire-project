import json
import math
from decimal import Decimal

import pytest
from pydantic import ValidationError

from scientific_tools.models import ScientificResult
from scientific_tools import convert_pressure, calculate_d2_diameter


def test_success_requires_data_and_no_errors():
    with pytest.raises(ValidationError, match="nonempty"):
        ScientificResult(status="success")
    with pytest.raises(ValidationError, match="cannot carry errors"):
        ScientificResult(status="success", result={"ok": True}, errors=["contradiction"])


def test_errors_require_explanation_but_may_have_failure_metadata():
    with pytest.raises(ValidationError, match="explanatory"):
        ScientificResult(status="error")
    good = ScientificResult(status="error", errors=["invalid"], result={"valid":False})
    assert good.result == {"valid": False}


@pytest.mark.parametrize("out", [{"x": float("nan")}, {"x": [1, {"y":float("inf")}]},
                                     {"x":float("-inf")}, {"x":Decimal("NaN")}])
def test_nonfinite_outputs_are_rejected(out):
    with pytest.raises(ValidationError, match="NaN or infinity"):
        ScientificResult(status="success", result=out)


def test_bad_user_inputs_are_still_safely_serialized():
    bad = convert_pressure(float("nan"),"kPa","bar")
    assert bad.status == "error"
    assert bad.to_dict()["inputs"]["value"] == "nan"
    json.dumps(bad.to_dict(), allow_nan=False)


def test_version_on_legacy_tools():
    result = calculate_d2_diameter(1,0.5,1)
    assert result.status == "success"
    assert result.to_dict()["software_version"] == "0.3.1"
