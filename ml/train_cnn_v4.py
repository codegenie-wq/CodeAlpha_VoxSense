import os
os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"

import numpy as np
import tensorflow as tf
import matplotlib.pyplot as plt

from tensorflow.keras import layers, Model, regularizers

from tensorflow.keras.callbacks import (
    Callback,
    EarlyStopping,
    ReduceLROnPlateau,
    ModelCheckpoint
)

from sklearn.metrics import (
    accuracy_score,
    f1_score,
    classification_report
)

from sklearn.utils.class_weight import compute_class_weight

tf.keras.utils.set_random_seed(42)

EMOTIONS = [
    "Neutral", "Calm", "Happy", "Sad",
    "Angry", "Fearful", "Disgust", "Surprised"
]

# Load data

with np.load("dataset_v4.npz") as data:

    X_train = data["X_train"]
    X_val = data["X_val"]

    y_train = data["y_train"]
    y_val = data["y_val"]

# Normalize using training data only

mean = X_train.mean(axis=(0, 2), keepdims=True)

std = X_train.std(axis=(0, 2), keepdims=True) + 1e-6

np.savez(
    "normalization_v4.npz",
    mean=mean,
    std=std
)

X_train -= mean
X_train /= std

X_val -= mean
X_val /= std

X_train = X_train.transpose(0, 2, 1)
X_val = X_val.transpose(0, 2, 1)

# Class weights

classes = np.unique(y_train)

weights = compute_class_weight(
    class_weight="balanced",
    classes=classes,
    y=y_train
)

class_weights = dict(
    zip(classes.tolist(), weights.tolist())
)

print("Class weights:", class_weights)

# Macro F1 callback

class MacroF1Callback(Callback):

    def on_epoch_end(self, epoch, logs=None):

        predictions = self.model.predict(
            X_val, verbose=0
        ).argmax(axis=1)

        score = f1_score(
            y_val,
            predictions,
            labels=np.arange(8),
            average="macro",
            zero_division=0
        )

        logs["val_macro_f1"] = score

        print(f" - val_macro_f1: {score:.4f}")


# Build model

reg = regularizers.l2(0.0002)

inputs = layers.Input(shape=(130, 85))

x = layers.GaussianNoise(0.05)(inputs)

for filters in [64, 64, 96]:

    x = layers.Conv1D(
        filters,
        kernel_size=5,
        padding="same",
        kernel_regularizer=reg
    )(x)

    x = layers.LayerNormalization()(x)
    x = layers.Activation("relu")(x)
    x = layers.MaxPooling1D(2)(x)
    x = layers.SpatialDropout1D(0.20)(x)

avg = layers.GlobalAveragePooling1D()(x)
maximum = layers.GlobalMaxPooling1D()(x)

x = layers.Concatenate()([avg, maximum])

x = layers.Dense(
    96,
    activation="relu",
    kernel_regularizer=reg
)(x)

x = layers.Dropout(0.40)(x)

outputs = layers.Dense(
    8,
    activation="softmax"
)(x)

model = Model(inputs, outputs)

model.compile(
    optimizer=tf.keras.optimizers.Adam(0.0005),
    loss="sparse_categorical_crossentropy",
    metrics=["accuracy"]
)

model.summary()

# Training callbacks

callbacks = [

    MacroF1Callback(),

    ModelCheckpoint(
        "voxsense_cnn_v4.keras",
        monitor="val_macro_f1",
        mode="max",
        save_best_only=True
    ),

    EarlyStopping(
        monitor="val_macro_f1",
        mode="max",
        patience=15,
        restore_best_weights=True
    ),

    ReduceLROnPlateau(
        monitor="val_macro_f1",
        mode="max",
        factor=0.5,
        patience=6,
        min_lr=0.00001
    )
]

# Train

history = model.fit(
    X_train,
    y_train,
    validation_data=(X_val, y_val),
    epochs=80,
    batch_size=64,
    class_weight=class_weights,
    callbacks=callbacks
)

# Evaluate best checkpoint

model = tf.keras.models.load_model(
    "voxsense_cnn_v4.keras"
)

predictions = model.predict(
    X_val,
    verbose=0
).argmax(axis=1)

accuracy = accuracy_score(y_val, predictions)

f1 = f1_score(
    y_val,
    predictions,
    average="macro"
)

print("\nCNN V4 Validation Results")
print(f"Accuracy: {accuracy * 100:.2f}%")
print(f"Macro F1: {f1:.4f}")

print("\nClassification Report:")

print(classification_report(
    y_val,
    predictions,
    labels=np.arange(8),
    target_names=EMOTIONS,
    zero_division=0
))

np.savez(
    "training_history_v4.npz",
    **history.history
)

# Save graphs

for metric in ["accuracy", "loss"]:

    plt.figure(figsize=(10, 5))

    plt.plot(
        history.history[metric],
        label="Training"
    )

    plt.plot(
        history.history["val_" + metric],
        label="Validation"
    )

    plt.xlabel("Epoch")
    plt.ylabel(metric.capitalize())
    plt.title("VoxSense CNN V4 - " + metric)
    plt.legend()
    plt.grid(alpha=0.3)
    plt.tight_layout()

    plt.savefig(f"cnn_v4_{metric}.png")
    plt.close()

plt.figure(figsize=(10, 5))
plt.plot(history.history["val_macro_f1"])
plt.xlabel("Epoch")
plt.ylabel("Macro F1")
plt.title("VoxSense CNN V4 - Validation Macro F1")
plt.grid(alpha=0.3)
plt.tight_layout()
plt.savefig("cnn_v4_f1.png")
plt.close()

print("CNN V4 training completed!")