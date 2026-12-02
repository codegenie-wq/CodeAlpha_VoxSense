import numpy as np

from sklearn.linear_model import LogisticRegression
from sklearn.ensemble import RandomForestClassifier
from sklearn.svm import SVC
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.metrics import accuracy_score, f1_score

data = np.load("split_data.npz")

def convert_features(X):
    return np.concatenate([
        X.mean(axis=2),
        X.std(axis=2),
        X.max(axis=2),
        X.min(axis=2)
    ], axis=1)

X_train = convert_features(data["X_train"])
X_val = convert_features(data["X_val"])

y_train = data["y_train"]
y_val = data["y_val"]

models = {
    "Logistic Regression": make_pipeline(
        StandardScaler(),
        LogisticRegression(
            max_iter=2000,
            class_weight="balanced"
        )
    ),

    "Random Forest": RandomForestClassifier(
        n_estimators=300,
        random_state=42,
        class_weight="balanced",
        n_jobs=-1
    ),

    "SVM": make_pipeline(
        StandardScaler(),
        SVC(
            kernel="rbf",
            class_weight="balanced"
        )
    )
}

for name, model in models.items():
    model.fit(X_train, y_train)

    predictions = model.predict(X_val)

    accuracy = accuracy_score(y_val, predictions)
    f1 = f1_score(y_val, predictions, average="macro")

    print(f"\n{name}")
    print(f"Accuracy: {accuracy * 100:.2f}%")
    print(f"Macro F1: {f1:.4f}")