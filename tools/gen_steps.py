"""One-off helper: turns the executed term-project notebook cells into the readable step scripts under neurosetu/analysis/steps/.
Usage: python tools/gen_steps.py /path/to/build_nb.py   (the steps are checked in; you do not need to run this again)."""
import re, sys, os, tempfile
from pathlib import Path
src = Path(sys.argv[1]).read_text()
ns = {}
cwd = os.getcwd(); os.chdir(tempfile.mkdtemp()); exec(compile(src, "build_nb", "exec"), ns); os.chdir(cwd)
C = ns["C"]
SEC = {  # step name -> (title, code cell indexes, markdown cells that explain it)
    "s0_load": ("Load the 88-person table and set up", [1], [0]),
    "s1_eda": ("B and C. Data understanding and exploratory statistical analysis", [3, 5], [2, 4, 6]),
    "s2_unit1": ("D. Unit I statistical analysis (Welch, ANOVA, chi-square, Fisher, Holm, Spearman)", [8, 9, 11], [7, 10, 12]),
    "s3_bayes": ("E. Conditional probability and Bayes' theorem", [14], [13, 15]),
    "s4_bn": ("F. PGM 1: discrete Bayesian network (pgmpy) with inference queries", [17, 18, 19], [16, 20]),
    "s5_eval": ("F. Honest evaluation: leave-one-person-out", [22], [21, 23]),
    "s6_mrf": ("F2. PGM 2: Gaussian Markov network over five scalp regions, and save results.json", [25, 27], [24, 26, 28]),
}
def fix(code: str) -> str:
    code = code.replace("import os; os.makedirs('figs', exist_ok=True)\n", "")
    code = code.replace("pd.read_csv('ds004504_regional_ratios.csv')", "pd.read_csv(CSV)")
    code = re.sub(r"'figs/([^']+)'", r"f'{FIGS}/\1'", code)
    code = code.replace("open('results.json', 'w')", "open(RESULTS, 'w')")
    return code
out = Path("neurosetu/analysis/steps"); out.mkdir(parents=True, exist_ok=True)
for name, (title, codes, mds) in SEC.items():
    doc = "\n\n".join(C[i].source.strip() for i in mds)
    body = "\n\n".join(fix(C[i].source.strip()) for i in codes)
    (out / f"{name}.py").write_text(f'"""{title}\n\nRun through neurosetu.analysis.run (shared namespace: CSV, FIGS, RESULTS, df, R, rng ...).\n\n{doc.replace(chr(34)*3, chr(39)*3)}\n"""\n{body}\n')
print("wrote", len(SEC), "steps")
