import { ObjectId } from "mongodb";
import { AppError } from "../middleware/error.js";

export function toObjectId(value: string, label = "id"): ObjectId {
  if (!ObjectId.isValid(value) || new ObjectId(value).toHexString() !== value) {
    throw new AppError(400, `Invalid ${label}`);
  }
  return new ObjectId(value);
}