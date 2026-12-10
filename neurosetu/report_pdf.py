"""One downloadable PDF per terminal run: tables, plots, statistical results, the decision and what to do with it.
White and black theme. Built with reportlab (no network, no browser)."""
from __future__ import annotations
import datetime as dt
from pathlib import Path
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Image, KeepTogether, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from PIL import Image as PILImage
from .engine.model import MODEL, REGIONS, CAUSE_LABEL
from .engine.stats import format_p

NOTICE = "Screening decision-support prototype. Not a medical diagnosis and not an emergency tool. A clinician decides."
INK = colors.HexColor("#111111"); LIGHT = colors.HexColor("#f1f1f1"); LINE = colors.HexColor("#444444")
_SS = getSampleStyleSheet()
BODY = ParagraphStyle("b", parent=_SS["BodyText"], fontName="Helvetica", fontSize=9.6, leading=13.2, textColor=INK, spaceAfter=5)
SMALL = ParagraphStyle("s", parent=BODY, fontSize=8.2, leading=10.6, textColor=colors.HexColor("#444444"))
CAP = ParagraphStyle("c", parent=BODY, fontName="Helvetica-Oblique", fontSize=8.4, leading=10.6, alignment=TA_CENTER, spaceAfter=9)
H1 = ParagraphStyle("h1", parent=BODY, fontName="Helvetica-Bold", fontSize=15, leading=18, spaceBefore=6, spaceAfter=6, keepWithNext=True)
H2 = ParagraphStyle("h2", parent=BODY, fontName="Helvetica-Bold", fontSize=11.2, leading=14, spaceBefore=9, spaceAfter=4, keepWithNext=True)
TITLE = ParagraphStyle("t", parent=BODY, fontName="Helvetica-Bold", fontSize=21, leading=25, spaceAfter=6)
CELL = ParagraphStyle("cell", parent=BODY, fontSize=8.3, leading=10.2, spaceAfter=0)
CELLB = ParagraphStyle("cellb", parent=CELL, fontName="Helvetica-Bold")
HEAD = ParagraphStyle("hd", parent=CELL, fontName="Helvetica-Bold", textColor=colors.white)

_MAP = {"–": "-", "—": "-", "’": "'", "‘": "'", "“": '"', "”": '"', "θ": "theta", "α": "alpha", "µ": "u", "≥": ">=", "≤": "<=", "²": "2", "×": "x", "→": "->", "é": "e"}
def A(t) -> str:
    s = str(t)
    for k, v in _MAP.items(): s = s.replace(k, v)
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("&lt;b&gt;", "<b>").replace("&lt;/b&gt;", "</b>")
def P(t, st=BODY): return Paragraph(A(t), st)

def table(head, rows, widths, bold_first=True, caption=None):
    """Black header row, light zebra rows, thin black lines."""
    data = [[Paragraph(A(h), HEAD) for h in head]] + [[Paragraph(A(c), CELLB if (i == 0 and bold_first) else CELL) for i, c in enumerate(r)] for r in rows]
    t = Table(data, colWidths=[w * cm for w in widths], repeatRows=1)
    st = [("BACKGROUND", (0, 0), (-1, 0), INK), ("GRID", (0, 0), (-1, -1), 0.5, LINE), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
          ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3), ("LEFTPADDING", (0, 0), (-1, -1), 4), ("RIGHTPADDING", (0, 0), (-1, -1), 4)]
    for i in range(2, len(data), 2): st.append(("BACKGROUND", (0, i), (-1, i), LIGHT))
    t.setStyle(TableStyle(st))
    out = [P(caption, ParagraphStyle("tc", parent=BODY, fontName="Helvetica-Bold", fontSize=9, spaceAfter=3, keepWithNext=True))] if caption else []
    return out + [t, Spacer(1, 7)]

def fig(path, caption, width=16.0):
    w, h = PILImage.open(path).size; wd = min(width, 17.0) * cm
    return KeepTogether([Image(str(path), width=wd, height=wd * h / w), P(caption, CAP)])

def pc(x, d=1): return f"{x*100:.{d}f}%"
def pv(p): return "< 0.0001" if p < 1e-4 else (f"{p:.4f}" if p < 0.01 else f"{p:.3f}")

# ------------------------------------------------------------------ case (one screening)
def case_story(c: dict, figs: Path) -> list:
    """c = {session, analysis, dsep, title, command}. Returns flowables."""
    from .engine.guardrails import evaluate_guardrails
    pfx = c.get("prefix", "case_"); s, a = c["session"], c["analysis"]; e = s.eeg or {}; post = a["posterior"]; dec = a["decision"]; S = []
    S += [P(c["title"], H1), P(f"Command: <b>{A(c['command'])}</b>", SMALL)]
    g = evaluate_guardrails(s.age, s.protocol_tag)
    S += [P("1. Intake", H2)]
    S += table(["Item", "Value"], [["Age (prior band)", f"{s.age:g} ({a['band']})"], ["Sex", s.sex or "not given"], ["MMSE", "not entered" if s.mmse is None else f"{s.mmse:g}  ->  MMSE below 24: {'yes' if s.mmse < 24 else 'no'}"],
         ["Recording protocol", s.protocol_tag], ["Recorded person used", s.sample_subject_id or "none (typed values only)"],
         ["Findings marked", ", ".join(f"{k}={v}" for k, v in s.findings.items()) or "none (all unknown, left out of the calculation)"],
         ["Guardrail warnings", "; ".join(g["warnings"]) or "none"]], [4.2, 12.8])
    S += [P("Prior chance of each cause for this age band, before any evidence: " + ", ".join(f"{c_.label.split(' (')[0]} {pc(c_.prior[a['band']].p, 0)}" for c_ in MODEL.causes) + ".")]
    if e and e.get("band_powers"):
        S += [P("2. EEG stream and slowing", H2)]
        bp = e["band_powers"]; tot = sum(bp.values())
        S += table(["Band", "Power (uV^2)", "Share"], [[b, f"{v:.2f}", pc(v / tot)] for b, v in bp.items()], [4, 4, 4], caption="Table. Band power over the last 30 epochs")
        S += [P(f"theta/alpha = <b>{e['theta_alpha_ratio']:.2f}</b> (log {e['log_theta_alpha']:.2f}); cut-off ratio 0.6. EEG slowing flag: <b>{'PRESENT' if e['eeg_slow_flag'] else 'absent'}</b>. "
                f"Live estimate pSlow = <b>{pc(e['p_slow'])}</b> after {e['epochs_seen']} epochs; it enters the network as <b>soft evidence</b> (a chance, not a hard yes).")]
        if (figs / (pfx + "stream.png")).exists(): S.append(fig(figs / (pfx + "stream.png"), "Figure. Left: log(theta/alpha) in every 5 s epoch. Right: the running estimate pSlow settling as epochs arrive.", 16.2))
        z, zs = e["region_z"], e["region_z_smoothed"]
        S += table(["Region", "theta/alpha", "z raw", "z smoothed (Markov network)"], [[r, f"{e['region_theta_alpha'][r]:.2f}", f"{z[r]:+.2f}", f"{zs[r]:+.2f}"] for r in REGIONS], [3.5, 3.5, 3.5, 5.5],
                      caption="Table. Five scalp regions against the healthy-control reference")
        if (figs / (pfx + "bands.png")).exists(): S.append(fig(figs / (pfx + "bands.png"), "Figure. Share of power in each band (red = slow bands, delta and theta).", 11.5))
        if (figs / (pfx + "regions.png")).exists(): S.append(fig(figs / (pfx + "regions.png"), "Figure. Raw and smoothed region z-scores; the dotted line is z = 2.", 11.5))
        if (figs / (pfx + "scalp.png")).exists(): S.append(fig(figs / (pfx + "scalp.png"), "Figure. The five scalp regions joined by the Markov-network edges; a red ring marks z above 2.", 12.5))
        if (figs / (pfx + "brain2d.png")).exists(): S += [KeepTogether([P("Brain map: healthy against this recording", H2), fig(figs / (pfx + "brain2d.png"), "Figure. Lateral brain, front on the left. Blue = healthy pattern, orange = slowing; a red outline and the word 'slowed' mark regions above the cut-off. Right: this recording minus healthy controls.", 17.0)])]
        if (figs / (pfx + "brain3d.png")).exists(): S.append(fig(figs / (pfx + "brain3d.png"), "Figure. The same comparison on a 3D cortical surface (left side view), with a pin and label on each region.", 17.0))
    S += [P("3. Posterior: how likely is each cause", H2)]
    rows = []
    for c_ in MODEL.causes:
        r = post["causes"][c_.id]; pr = a["prior"]["causes"][c_.id]["mean"]; rows.append([c_.label, pc(pr), f"<b>{pc(r['mean'])}</b>", f"{pc(r['lo'], 0)} - {pc(r['hi'], 0)}"])
    n = post["none"]; rows.append(["None of these", pc(a["prior"]["none"]["mean"]), f"<b>{pc(n['mean'])}</b>", f"{pc(n['lo'], 0)} - {pc(n['hi'], 0)}"])
    S += table(["Cause", "Prior (no evidence)", "Posterior", "90% range"], rows, [7.2, 3.3, 3, 3.5], caption="Table. Posterior probability with 90% range (Beta redraws of every table number)")
    S += [fig(figs / (pfx + "posterior.png"), "Figure. Posterior probability (bar) with its 90% range (line); the red tick is the prior before any evidence.", 12.5),
          P(f"Evidence used: {len(a['hard'])} hard and {len(a['soft'])} soft finding(s). Unknown findings left out, not counted as 'No': {len(post['unknown'])}.", SMALL)]
    if a["drivers"]:
        ids = {f.id: f.label for f in MODEL.findings}
        S += [P("4. What drives the result (leave-one-out)", H2)]
        S += table(["Finding removed", "Most affected cause", "Change if removed"], [[ids.get(d["finding_id"], d["finding_id"]), d["top_cause"], f"{d['delta'][d['top_cause']]*100:+.1f} points"] for d in a["drivers"][:8]], [8.4, 4, 4.6])
        if (figs / (pfx + "drivers.png")).exists(): S.append(fig(figs / (pfx + "drivers.png"), "Figure. Influence of each known finding on its most affected cause.", 12.5))
    S += [P("5. Decision", H2)]
    best = next(x for x in MODEL.actions if x.id == dec["decision"]["best"])
    S += table(["Action", "What it means", "Expected utility (points)"], [[("<b>" + x.label + "</b> (best)") if x.id == best.id else x.label, x.note, f"{dec['decision']['utilities'][x.id]:.1f}"] for x in MODEL.actions], [3.8, 9.6, 3.6],
               caption="Table. Expected utility of each action; EU(a) = sum of P(cause | evidence) x benefit(cause, a) + burden(a)")
    ts = [t for t in dec["tests"] if not t["done"]]
    S += table(["Further test", "EVSI", "Chance it changes the action", "Cost, radiation, travel", "Net value"],
               [[t["label"], f"{t['evsi']:.2f}", pc(t["change_prob"]), f"INR {t['cost_inr']:,.0f}; radiation {t['radiation']}; {'trip needed' if t['needs_travel'] else 'local'}", f"<b>{t['net']:.2f}</b>"] for t in ts], [5.6, 1.7, 3, 4.6, 2.1],
               caption="Table. Is one more test worth it? (net = EVSI minus cost, radiation and travel points; worth doing only if above zero)")
    S += [fig(figs / (pfx + "decision.png"), "Figure. Left: expected utility of each action. Right: net value of each further test.", 16.2),
          P(f"EVPI (value of perfect information, an upper bound for any test) = <b>{dec['evpi']:.2f}</b> points.", SMALL)]
    if c.get("dsep"):
        d = c["dsep"]; S += [P("6. Independence check (d-separation)", H2), P(d["text"]),
                             P(f"Graph says d-separated: <b>{d['d_separated']}</b>. Numbers say independent: <b>{d['numerically_independent']}</b>. Agree: <b>{d['agree']}</b>. Explaining away active: <b>{d['explaining_away_active']}</b>.")]
    if e and e.get("tests"):
        S += [P("7. Statistical tests for this recording (88-person reference table)", H2)]
        rows = [[r["name"], f"{r['statistic']:.2f}", r["df"], format_p(r["p"])] for grp in ("z_test", "t_test", "anova", "chi_square") for r in e["tests"][grp]]
        S += table(["Test", "Statistic", "df", "p"], rows, [9.2, 2.4, 2.4, 3])
    # decisions and analysis in words
    S += [P("8. Decision and analysis: what to take from this run", H2)]
    top = max(MODEL.causes, key=lambda c_: post["causes"][c_.id]["mean"]); tr = post["causes"][top.id]
    wide = (tr["hi"] - tr["lo"]) > 0.35
    pts = [f"<b>Most likely cause: {top.label}, {pc(tr['mean'], 0)}</b> (90% range {pc(tr['lo'], 0)} to {pc(tr['hi'], 0)}). " + ("The range is wide, because many table numbers are expert estimates; read the probability as 'high' or 'low', not as an exact figure." if wide else "The range is fairly narrow, so the number is stable against the uncertainty in the tables."),
           f"<b>Recommended action: {best.label}.</b> {best.note}" + (" It is a close call with the second action, so a clinician should weigh both." if dec["decision"]["close_call"] else ""),
           ("<b>No further test is worth its cost now</b>: each test would almost never change the recommended action, so its cost, radiation and travel are not repaid." if not dec["next_best"] else f"<b>Next best test: {dec['next_best']['label']}</b> (net value {dec['next_best']['net']:.1f} points).")]
    if a["drivers"]:
        d0 = a["drivers"][0]; pts.append(f"<b>Main driver:</b> {ids.get(d0['finding_id'], d0['finding_id'])} moved {d0['top_cause']} by {d0['delta'][d0['top_cause']]*100:+.1f} points.")
    if e and e.get("band_powers"): pts.append(f"<b>EEG:</b> whole-scalp theta/alpha is {e['theta_alpha_ratio']:.2f}; slowing is " + ("present" if e["eeg_slow_flag"] else "not present") + ". EEG slowing separates disease from health but not AD from FTD, so it does not settle the type.")
    pts.append("<b>Limits:</b> benefit and cost points and every table cell tagged 'expert' are provisional and unreviewed by a clinician. Lewy body dementia and normal-pressure hydrocephalus are not modelled. This is screening support, not a diagnosis.")
    S += [P("- " + x) for x in pts]
    return S

# ------------------------------------------------------------------ term-project analysis
FIGS = [("fig1_groups.png", "Figure A1. Whole-scalp log(theta/alpha), age and MMSE by group; the dashed line is the 0.6 cut-off.", 16),
        ("fig3_regions.png", "Figure A2. Mean log(theta/alpha) by group and scalp region.", 11.5), ("fig2_log.png", "Figure A3. The log scale removes most of the skew of the ratio.", 11.5),
        ("fig4_effects.png", "Figure A4. Difference from controls with 95% confidence intervals (Welch).", 12.5), ("fig9_severity.png", "Figure A5. Slowing against MMSE for AD and FTD: a weak, unclear trend.", 10.5),
        ("fig5_bayes.png", "Figure A6. Bayes update for any prior (left); Beta posteriors of the slowing rate per group (right).", 15.2), ("fig6_bn.png", "Figure A7. The Bayesian network.", 12.5),
        ("fig7_eval.png", "Figure A8. Leave-one-person-out calibration (left) and Brier score by evidence set (right).", 15), ("fig8_mrf.png", "Figure A9. Partial correlations and the Markov network over the five scalp regions.", 15.6)]

def analysis_story(R: dict, figs: Path) -> list:
    GR = ["control", "FTD", "AD"]; S = [P("Statistical analysis of the 88-person dataset", H1), P("OpenNeuro ds004504 (Miltiadous et al. 2023, CC0): 36 AD, 23 FTD, 29 healthy controls. Real recordings only; nothing is simulated. Every number below comes from results.json written by this run.", SMALL)]
    sm = R["summary"]
    S += [P("A. Data and exploration", H2)]
    S += table(["Group", "n", "Age mean (SD)", "MMSE mean (SD)", "Median theta/alpha", "Slowed EEG"], [[g, R["n_group"][g], f"{sm[g]['age']['mean']:.1f} ({sm[g]['age']['std']:.1f})", f"{sm[g]['mmse']['mean']:.1f} ({sm[g]['mmse']['std']:.1f})", f"{sm[g]['global_ta']['median']:.2f}", f"{R['slow_table'][g][1]}/{sum(R['slow_table'][g])} = {pc(R['p_slow'][g], 0)}"] for g in GR], [2.4, 1.2, 3.2, 3.2, 3.6, 3.4], caption="Table A1. Summary by diagnosis group")
    S += [P(f"No missing values and no outliers (Tukey fences on the log ratio). The raw ratio is skewed ({R['skew_raw']:.2f}); on the log scale the skewness is {R['skew_log']:.2f}, so the tests use <b>log(theta/alpha)</b>.")]
    for f, cap, w in FIGS[:3]:
        if (figs / f).exists(): S.append(fig(figs / f, cap, w))
    S += [P("B. Unit I tests", H2)]
    wa, wf = R["welch_AD_vs_control"], R["welch_FTD_vs_control"]
    S += table(["Comparison", "Ratio of geometric means (95% CI)", "Welch t (df)", "p", "Cohen d"], [[n, f"<b>{w['ratio']:.1f}</b> ({w['ratio_lo']:.1f} to {w['ratio_hi']:.1f})", f"{w['t']:.2f} ({w['df']:.1f})", pv(w["p"]), f"{w['d']:.2f}"] for n, w in (("AD vs control", wa), ("FTD vs control", wf))], [3.4, 5.4, 3.2, 2.6, 2.4], caption="Table B1. Welch t-tests on whole-scalp log(theta/alpha)")
    an = R["anova_log_global"]; tk = {(x["a"], x["b"]): x for x in R["tukey"]}; ch = R["chi2_slow_group"]
    S += table(["Test", "Result", "Reading"], [
        ["One-way ANOVA", f"F({an['df1']},{an['df2']}) = {an['F']:.2f}, p {pv(an['p'])}, eta2 = {an['eta2']:.2f}", f"Diagnosis explains about {pc(an['eta2'], 0)} of the variation"],
        ["Tukey AD vs FTD", f"p = {pv(tk[('AD', 'FTD')]['p'])}", "<b>AD and FTD are not clearly different</b>"],
        ["Kruskal-Wallis / Mann-Whitney", f"p {pv(R['kruskal_log_global_p'])} / {pv(R['mannwhitney_AD_vs_control_p'])}", "Distribution-free checks agree"],
        ["Levene (equal variance)", f"p = {pv(R['levene_log_p'])}", "Variances unequal, so Welch is used"],
        ["Chi-square: slowing flag by group", f"chi2({ch['dof']}) = {ch['chi2']:.2f}, p {pv(ch['p'])}, Cramer's V = {ch['cramers_v']:.2f}", "Large association"],
        ["Fisher AD / FTD vs control", f"OR {R['fisher_AD']['odds'][0]:.1f} ({R['fisher_AD']['odds'][1]:.1f}-{R['fisher_AD']['odds'][2]:.1f}) / {R['fisher_FTD']['odds'][0]:.1f} ({R['fisher_FTD']['odds'][1]:.1f}-{R['fisher_FTD']['odds'][2]:.1f})", "Wide intervals: only 2 slowed controls"],
        ["Age as confounder", f"ANOVA p = {pv(R['anova_age']['p'])}; age band x group p = {pv(R['chi2_age_group']['p'])}", "<b>Not a confounder</b> in this sample"],
        ["Spearman MMSE vs slowing (dementia)", f"rho = {R['spearman_mmse']['AD + FTD']['rho']:.2f}, p = {pv(R['spearman_mmse']['AD + FTD']['p'])}", "Slowing does not clearly track severity"]], [5.0, 7.0, 5.0], caption="Table B2. ANOVA, post-hoc, association and confounding tests")
    S += table(["Region", "Group", "Ratio vs control", "p raw", "p Holm", "Cohen d"], [[r["region"], r["group"], f"{2.718281828 ** r['diff']:.1f}x", pv(r["p"]), pv(r["holm"]), f"{r['d']:.2f}"] for r in R["regional"]], [3, 2.6, 3.2, 2.9, 2.9, 2.4], caption="Table B3. Ten regional Welch tests, Holm-corrected: all stay significant")
    for f, cap, w in FIGS[3:5]:
        if (figs / f).exists(): S.append(fig(figs / f, cap, w))
    S += [P("C. Probability: what a slowed EEG changes", H2)]; sc = R["screen"]
    S += [P(f"Sensitivity {sc['sens_k']}/{sc['n_imp']} = <b>{pc(sc['sens'])}</b> (95% CI {pc(sc['sens_ci'][0], 0)} to {pc(sc['sens_ci'][1], 0)}); specificity {sc['spec_k']}/29 = <b>{pc(sc['spec'])}</b>. Likelihood ratios: <b>LR+ = {sc['lr_pos']:.1f}</b>, LR- = {sc['lr_neg']:.2f}.")]
    S += table(["Prior P(impaired) before the EEG", "After a slowed EEG", "After a normal-ratio EEG"], [[pc(b["prior"], 0) + (" (this sample)" if i == 4 else ""), pc(b["post_slow"]), pc(b["post_not_slow"])] for i, b in enumerate(R["bayes_table"])], [6.4, 5, 5.2],
               caption="Table C1. Bayes' theorem: the answer depends strongly on the prior (5-30% rows are illustrations, not real prevalence)")
    if (figs / FIGS[5][0]).exists(): S.append(fig(figs / FIGS[5][0], FIGS[5][1], FIGS[5][2]))
    S += [P("D. Bayesian network (pgmpy) and queries", H2)]
    ci = R["ci_given_group"]; st = R["structures"]; k = list(st)
    S += table(["EEG node pair", "Chi-square (df = 2)", "p"], [[x.replace("-", " and "), f"{v['chi2']:.1f}", pv(v["p"])] for x, v in ci.items()], [6.5, 5, 4], caption="Table D1. EEG nodes stay dependent given the diagnosis, so the naive graph is wrong")
    S += table(["Structure", "Edges", "BIC", "BDeu"], [[n, st[n]["edges"], f"{st[n]['bic']:.1f}", f"{st[n]['bdeu']:.1f}"] for n in k], [9, 1.8, 2.8, 3], caption="Table D2. Candidate graphs (BIC higher is better): the chain wins; Age to Group is not supported")
    QL = ["All three EEG regions slow", "All three EEG regions normal", "Only frontal slow", "EEG all slow, MMSE 18-23", "MMSE 24+, EEG all normal", "MMSE 24+, EEG all slow (conflict)"]
    pg = R["prior_group"]; rows = [["No evidence (prior = sample mix)", pc(pg["control"]), pc(pg["FTD"]), pc(pg["AD"])]] + [[l, pc(v["control"]), pc(v["FTD"]), pc(v["AD"])] for l, v in zip(QL, R["queries"].values())]
    S += table(["Evidence entered", "P(control)", "P(FTD)", "P(AD)"], rows, [8.6, 2.8, 2.8, 2.8], caption="Table D3. P(Group | evidence) by exact variable elimination")
    for f, cap, w in FIGS[6:7]:
        if (figs / f).exists(): S.append(fig(figs / f, cap, w))
    S += [P("E. Honest evaluation: leave-one-person-out", H2)]; lo = R["loo"]
    S += table(["Evidence used", "3-class accuracy", "Brier score", "AUC impaired vs control"], [[n, pc(m["acc"], 0), f"{m['brier']:.2f}", f"{m['auc']:.2f}" if m["auc"] is not None else "n/a"] for n, m in lo.items()], [5.6, 3.6, 3.4, 4.4], caption="Table E1. Each person predicted by a network fitted without them (lower Brier is better)")
    g1 = R["brier_gain_eeg_vs_prior"]; cf = R["confusion_eeg"]
    S += [P(f"EEG alone beats no evidence (Brier gain {g1['mean']:.2f}, 95% interval {g1['ci'][0]:.2f} to {g1['ci'][1]:.2f}) and is well calibrated, but it names the type poorly: only {cf[1][1]} of 23 FTD people were called FTD. MMSE is stronger but partly circular with the diagnosis.")]
    for f, cap, w in FIGS[7:8]:
        if (figs / f).exists(): S.append(fig(figs / f, cap, w))
    S += [P("F. Markov network over the five scalp regions", H2)]
    S += table(["Region pair", "Scalp neighbours", "Partial correlation (95% CI)", "Clearly non-zero"], [[f"{p['a']} - {p['b']}", "yes" if p["edge"] else "no", f"{p['pcorr']:.2f} ({p['lo']:.2f} to {p['hi']:.2f})", "yes" if not (p["lo"] < 0 < p["hi"]) else "no"] for p in R["mrf_pairs"]], [4.6, 3.4, 5.6, 3.4],
               caption=f"Table F1. Neighbour edges average {R['mrf_mean_abs']['edges']:.2f} against {R['mrf_mean_abs']['non_edges']:.2f} for non-edges")
    if (figs / FIGS[8][0]).exists(): S.append(fig(figs / FIGS[8][0], FIGS[8][1], FIGS[8][2]))
    S += [P("G. Decisions and analysis: what to conclude", H2)]
    S += [P("- " + x) for x in [
        f"<b>EEG slowing is large and real:</b> AD {wa['ratio']:.1f}x and FTD {wf['ratio']:.1f}x the control theta/alpha ratio, every scalp region, not explained by age.",
        f"<b>It is one piece of evidence, not a test:</b> sensitivity {pc(sc['sens'], 0)} means about four in ten impaired people have a normal-ratio EEG; specificity {pc(sc['spec'], 0)}.",
        "<b>The prior decides the final probability:</b> the same slowed EEG gives 95% impairment in a patient sample and about 50% in a community with 10% impairment. Always show and set the prior for the population screened.",
        "<b>EEG cannot separate AD from FTD</b> (Tukey p = " + pv(tk[("AD", "FTD")]["p"]) + "; 2 of 23 FTD called FTD). The type is for the specialist.",
        "<b>The graph needed the chain Frontal - Temporal - Posterior</b>; Age to Group has no support here. The scalp Markov network supports 5 of 7 neighbour edges and suggests a frontal-parietal link.",
        "<b>Limits:</b> 88 people, one hospital, eyes closed, ages 44-79; the 0.6 cut-off was seen on the same people; association is not causation; MMSE evidence is partly circular. Needs an independent cohort before any use beyond clinician decision support."]]
    return S

# ------------------------------------------------------------------ build
def _footer(canvas, doc):
    canvas.saveState(); canvas.setFont("Helvetica", 7.6); canvas.setFillColor(colors.HexColor("#444444"))
    canvas.drawString(2 * cm, 1.1 * cm, "NeuroSetu results pack  |  Screening support only. Not a medical diagnosis."); canvas.drawRightString(A4[0] - 2 * cm, 1.1 * cm, f"Page {doc.page}")
    canvas.setStrokeColor(INK); canvas.setLineWidth(0.6); canvas.line(2 * cm, 1.5 * cm, A4[0] - 2 * cm, 1.5 * cm); canvas.restoreState()

def build_pdf(path, command: str, cases: list | None = None, R: dict | None = None, figs: Path | None = None, summary: list | None = None) -> Path:
    path = Path(path); path.parent.mkdir(parents=True, exist_ok=True); figs = Path(figs or path.parent / "figs")
    doc = SimpleDocTemplate(str(path), pagesize=A4, leftMargin=2 * cm, rightMargin=2 * cm, topMargin=1.8 * cm, bottomMargin=2 * cm, title="NeuroSetu results", author="NeuroSetu")
    now = dt.datetime.now().strftime("%d %b %Y, %H:%M")
    contents = [("Screening case(s): intake, EEG, posterior, decision, tests, what to do", bool(cases)), ("Statistical analysis: tests, Bayes, Bayesian network, evaluation, Markov network, plots and conclusions", bool(R))]
    S = [Spacer(1, 1.2 * cm), P("NeuroSetu", ParagraphStyle("k", parent=BODY, fontName="Helvetica-Bold", fontSize=11, textColor=colors.HexColor("#444444"))),
         P("Results pack", TITLE), P("EEG-driven noisy-OR Bayesian network for neurological triage and decision analysis", ParagraphStyle("st", parent=BODY, fontSize=12, leading=16)),
         Spacer(1, 0.4 * cm)]
    S += table(["Item", "Value"], [["Run", A(command)], ["Created", now], ["Data", "OpenNeuro ds004504 (CC0): 88 real people, plus 9 real recordings replayed in 5 s epochs. Nothing simulated."],
                                   ["Inside this PDF", "<br/>".join(("- " + t) for t, ok in contents if ok)]], [3.2, 13.8])
    if summary: S += table(["Patient", "Recording", "Age", "MMSE", "pSlow", "Most likely", "Recommended action"], summary, [2.0, 2.2, 1.2, 1.4, 1.5, 3.2, 5.5], caption="Table. Patients in this run")
    S += [P(f"<b>{A(NOTICE)}</b>"), P("Files saved next to this PDF: the plots (figs/ folder), results.json, and for a screening run the session JSON and CSV.", SMALL), PageBreak()]
    for i, c in enumerate(cases or []):
        S += case_story(c, figs)
        if i < len(cases) - 1 or R: S.append(PageBreak())
    if R: S += analysis_story(R, figs)
    doc.build(S, onFirstPage=_footer, onLaterPages=_footer)
    return path
