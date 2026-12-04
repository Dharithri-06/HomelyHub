// ------------------------------------------------------------
//  User model
// ------------------------------------------------------------
//  - passwords are hashed with bcrypt (cost 12) before saving
//  - password / reset fields never leave the database by default
//  - admin accounts can only be created through the CLI script,
//    never through the public signup endpoint

import mongoose from "mongoose";
import validator from "validator";
import bcrypt from "bcrypt";
import crypto from "node:crypto";

const BCRYPT_ROUNDS = 12;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Please enter your name"],
      trim: true,
      maxLength: [50, "Your name cannot be longer than 50 characters"],
    },
    email: {
      type: String,
      required: [true, "Please enter an email ID"],
      unique: true,
      lowercase: true,
      trim: true,
      validate: [validator.isEmail, "Please enter a valid email address"],
    },
    password: {
      type: String,
      required: [true, "Please enter a password"],
      minlength: [6, "Your password must be at least 6 characters"],
      select: false,
    },
    passwordConfirm: {
      type: String,
      required: [true, "Please confirm your password"],
      validate: {
        // `this` is the document being saved
        validator(el) {
          if (this.isModified("password") && !el) return false;
          return el === this.password;
        },
        message: "Passwords are not the same",
      },
      select: false,
    },
    phoneNumber: {
      type: String,
      required: [true, "Please enter a phone number"],
      unique: true,
      trim: true,
    },
    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },
    avatar: {
      url: { type: String, default: "" },
      public_id: { type: String },
    },
    passwordChangedAt: { type: Date },
    passwordResetToken: { type: String, select: false, index: true },
    passwordResetExpires: { type: Date, select: false },
  },
  { timestamps: true },
);

// Strip every secret from anything sent to the client.
userSchema.set("toJSON", {
  transform(doc, ret) {
    delete ret.password;
    delete ret.passwordConfirm;
    delete ret.passwordResetToken;
    delete ret.passwordResetExpires;
    delete ret.__v;
    return ret;
  },
});

userSchema.index({ createdAt: -1 });

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, BCRYPT_ROUNDS);
  this.passwordConfirm = undefined;

  if (!this.isNew) {
    // give bcrypt time to finish before the timestamp is used
    this.passwordChangedAt = new Date(Date.now() - 1000);
  }
});

userSchema.methods.correctPassword = async function (candidatePassword, userPassword) {
  if (!userPassword) return false;
  return bcrypt.compare(candidatePassword, userPassword);
};

userSchema.methods.changedPasswordAfter = function (jwtTimestamp) {
  if (!this.passwordChangedAt) return false;
  const changedTimestamp = parseInt(this.passwordChangedAt.getTime() / 1000, 10);
  return jwtTimestamp < changedTimestamp;
};

userSchema.methods.createPasswordResetToken = function () {
  const resetToken = crypto.randomBytes(32).toString("hex");
  this.passwordResetToken = crypto
    .createHash("sha256")
    .update(resetToken)
    .digest("hex");
  this.passwordResetExpires = Date.now() + 10 * 60 * 1000; // 10 minutes
  return resetToken;
};

const User = mongoose.models.User || mongoose.model("User", userSchema);

export { User, BCRYPT_ROUNDS };
export default User;
