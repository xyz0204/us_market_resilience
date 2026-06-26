"""
protocol_linter.py — 冻结规格完整性检查器

开工第一步：在运行 V1 换皮诊断或任何后续步骤之前，必须调用 run_linter()。
若规格文件不存在、哈希不匹配、或必填字段缺失，直接抛出异常并拒绝运行。
"""

import hashlib
import sys
from pathlib import Path

SPEC_FILE = Path(__file__).parent / "specs" / "frozen_spec_v7.yaml"
HASH_FILE = Path(__file__).parent / "specs" / "frozen_spec_v7.sha256"

EXPECTED_HASH = "f3df47eb57ebcfe605ccbbfb2a34c16dcd32c9048217189d50f498224a38f566"

REQUIRED_DIMENSION_FIELDS = [
    "id", "label", "series", "formula", "direction",
    "freq_aggregation", "release_timing", "missing_rule", "start_date",
]

REQUIRED_UNIVERSAL_FIELDS = [
    "pit_ranking",
    "stale_signal_warning",
    "anti_lookahead_assertion",
    "dimension_absence",
]

REQUIRED_V1_FIELDS = [
    "pc1_dominance",
    "regression_explained",
    "case_2017",
    "case_2011_aug_oct",
    "kill_condition",
]

EXPECTED_DIMENSION_IDS = [
    "interest_rate_policy",
    "duration_supply",
    "liquidity",
    "primary_supply",
    "volatility_structure",
    "inflation",
]


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def run_linter(allow_missing_v1_thresholds: bool = False) -> None:
    """
    检查冻结规格是否完整且哈希匹配。
    任何检查失败都抛出 ProtocolViolationError，调用方不得捕获后继续运行。

    allow_missing_v1_thresholds=True 仅允许在 Phase A 数据层阶段使用，
    V1 运行前必须以 allow_missing_v1_thresholds=False 再次调用。
    """
    errors = []

    # ── 1. 规格文件存在 ──
    if not SPEC_FILE.exists():
        raise ProtocolViolationError(
            f"冻结规格文件不存在: {SPEC_FILE}\n"
            "必须先创建并哈希 frozen_spec_v6.yaml 再运行任何步骤。"
        )

    # ── 2. 哈希匹配 ──
    actual_hash = _sha256_file(SPEC_FILE)
    if actual_hash != EXPECTED_HASH:
        raise ProtocolViolationError(
            f"冻结规格哈希不匹配！\n"
            f"  期望: {EXPECTED_HASH}\n"
            f"  实际: {actual_hash}\n"
            "规格文件在哈希存档后被修改。本次运行终止。\n"
            "任何修改均视为新版本研究，不得回写为本版证据。"
        )

    # ── 3. 解析 YAML ──
    try:
        import yaml
    except ImportError:
        raise ProtocolViolationError(
            "缺少 PyYAML 依赖。请先运行: pip install pyyaml"
        )

    with open(SPEC_FILE, "r", encoding="utf-8") as f:
        spec = yaml.safe_load(f)

    # ── 4. 六维度完整性 ──
    dims = {d["id"]: d for d in spec.get("dimensions", [])}
    for expected_id in EXPECTED_DIMENSION_IDS:
        if expected_id not in dims:
            errors.append(f"缺少维度定义: {expected_id}")
        else:
            dim = dims[expected_id]
            for field in REQUIRED_DIMENSION_FIELDS:
                if field not in dim:
                    errors.append(f"维度 {expected_id} 缺少必填字段: {field}")

    # ── 5. 通用规则完整性 ──
    universal = spec.get("universal_rules", {})
    for field in REQUIRED_UNIVERSAL_FIELDS:
        if field not in universal:
            errors.append(f"universal_rules 缺少: {field}")

    pit = universal.get("pit_ranking", {})
    for key in ["boundary_lower_pct", "boundary_upper_pct", "min_history_months",
                "classification_rules"]:
        if key not in pit:
            errors.append(f"universal_rules.pit_ranking 缺少: {key}")

    # ── 6. V1 诊断阈值完整性 ──
    if not allow_missing_v1_thresholds:
        v1 = spec.get("v1_diagnostic_thresholds", {})
        if not v1:
            errors.append(
                "v1_diagnostic_thresholds 完全缺失。"
                "V1 判据必须在运行前以数值形式冻结。"
            )
        else:
            for field in REQUIRED_V1_FIELDS:
                if field not in v1:
                    errors.append(f"v1_diagnostic_thresholds 缺少: {field}")
            kill = v1.get("kill_condition", {})
            if "required_conditions" not in kill:
                errors.append("v1_diagnostic_thresholds.kill_condition 缺少 required_conditions")

    # ── 7. 报告 ──
    if errors:
        msg = "协议校验失败，拒绝运行：\n" + "\n".join(f"  ✗ {e}" for e in errors)
        raise ProtocolViolationError(msg)

    print("✓ 协议校验通过")
    print(f"  规格版本:  {spec.get('spec_version', '?')}")
    print(f"  冻结日期:  {spec.get('frozen_date', '?')}")
    print(f"  SHA-256:   {actual_hash}")
    print(f"  维度数量:  {len(dims)} / {len(EXPECTED_DIMENSION_IDS)}")
    if allow_missing_v1_thresholds:
        print("  V1 阈值:   跳过检查（Phase A 模式）")
    else:
        print("  V1 阈值:   已验证")


class ProtocolViolationError(Exception):
    """规格校验失败时抛出，不得被吞掉后继续运行。"""
    pass


if __name__ == "__main__":
    phase_a_mode = "--phase-a" in sys.argv
    try:
        run_linter(allow_missing_v1_thresholds=phase_a_mode)
    except ProtocolViolationError as e:
        print(f"\n{'='*60}\n协议违规 — 运行已终止\n{'='*60}\n{e}\n", file=sys.stderr)
        sys.exit(1)
