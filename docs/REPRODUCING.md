# Reproducing the released ML pipeline

The original preprocessing and training sources are retained. These commands write to a separate work folder. Retraining can yield different numerical results across hardware, kernels, and dependency versions.

## External data layout

Download **Audio_Speech_Actors_01-24.zip** from [RAVDESS on Zenodo](https://zenodo.org/records/1188976). Extract its 24 Actor directories directly beneath an external `dataset` folder. Use **AudioWAV** from the [CREMA-D project](https://github.com/CheyneyComputerScience/CREMA-D) in an external `cremad` folder. Fetch actual Git LFS files if using the repository. Keep the full datasets and generated arrays outside the release tree.

```text
reproduction-work/
├── dataset/
│   ├── Actor_01/*.wav
│   └── …
└── cremad/
    └── *.wav
```

A separate workspace can contain Windows directory junctions named `dataset` and `cremad` pointing to the original extracts. The retained scripts scan these names recursively.

## Prepare, train, and evaluate

Open PowerShell in the repository root after bootstrapping the launcher. Set `VOXSENSE_REPRO_WORK` to the prepared external folder before running the commands.

```powershell
$repo = (Get-Location).Path
$python = Join-Path $repo '.venv/Scripts/python.exe'
$work = (Resolve-Path -LiteralPath $env:VOXSENSE_REPRO_WORK).Path
& $python -m pip install -r (Join-Path $repo 'ml/requirements.txt')
$env:PYTHONPATH = $repo
Push-Location $work
try {
    foreach ($script in 'explore.py', 'prepare_dataset.py', 'split_data.py', 'baseline.py',
        'prepare_v3.py', 'prepare_v4.py', 'train_cnn_v4.py', 'evaluate.py') {
        & $python (Join-Path $repo "ml/$script")
        if ($LASTEXITCODE -ne 0) { throw "$script failed" }
    }
} finally {
    Pop-Location
}
```

1. `explore.py` counts RAVDESS classes. `audio_analysis.py` is an optional interactive waveform exploration script.
2. `prepare_dataset.py` generates the baseline MFCC arrays through the older MFCC-only preprocessing chain. `split_data.py` reproduces the actor split using NumPy seed 42 and separate permutations for odd and even actor IDs. `baseline.py` fits the three traditional classifiers on the training actors and reports validation scores.
3. `prepare_v3.py` applies the released 85-channel extractor and seed-42 augmentation. Only RAVDESS training recordings receive the three augmented copies. Validation and test remain unaugmented.
4. `prepare_v4.py` adds CREMA-D to the training set with its original six-class mapping. The validation and test arrays remain the same RAVDESS examples.
5. `train_cnn_v4.py` fits normalization on training data and trains with seed 42. The original class weights, hyperparameters, augmentation, checkpointing, and validation Macro F1 selection are preserved.
6. `evaluate.py` scores held-out data and writes a confusion matrix and classification metrics. The original JSON-export script embeds the released validation values. For a new run, take its validation results from that run’s training output.

## Verify the frozen release without retraining

From the repository root, set `VOXSENSE_HELDOUT_NPZ` to the external V4 dataset array and run:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

The test reads `X_test` and `y_test`, uses the released weights and normalization, then compares the resulting confusion matrix and metrics with `model_metrics.json`. The compact [corpus metadata](../artifacts/corpus.json) records the archived split actor IDs and source recording counts. It allows Studio to report the training and evaluation actor counts independently of the full datasets.
