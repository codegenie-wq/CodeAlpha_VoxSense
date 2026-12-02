import numpy as np

data = np.load("processed_data.npz")

X = data["X"]
y = data["y"]
actors = data["actors"]

rng = np.random.default_rng(42)

male = rng.permutation(np.arange(1, 25, 2))
female = rng.permutation(np.arange(2, 25, 2))

train_actors = np.concatenate([male[:8], female[:8]])
val_actors = np.concatenate([male[8:10], female[8:10]])
test_actors = np.concatenate([male[10:], female[10:]])

train = np.isin(actors, train_actors)
val = np.isin(actors, val_actors)
test = np.isin(actors, test_actors)

X_train, y_train = X[train], y[train]
X_val, y_val = X[val], y[val]
X_test, y_test = X[test], y[test]

print("Training:", X_train.shape)
print("Validation:", X_val.shape)
print("Testing:", X_test.shape)

np.savez_compressed(
    "split_data.npz",
    X_train=X_train,
    y_train=y_train,
    X_val=X_val,
    y_val=y_val,
    X_test=X_test,
    y_test=y_test,
    train_actors=train_actors,
    val_actors=val_actors,
    test_actors=test_actors
)