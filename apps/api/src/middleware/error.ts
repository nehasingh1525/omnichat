import type { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { redactSecrets } from "../security/redact.js";
import { SsrfError } from "../security/ssrf.js";

export class HttpError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (res.headersSent) {
    res.end();
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: redactSecrets(err.message),
        details: err.details,
      },
    });
    return;
  }

  if (err instanceof SsrfError) {
    res.status(400).json({
      error: {
        code: err.code,
        message: redactSecrets(err.message),
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request payload.",
        details: err.flatten().fieldErrors,
      },
    });
    return;
  }

  const message = err instanceof Error ? err.message : "Internal server error";
  console.error("[API Error]", redactSecrets(message));
  res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected server error occurred.",
    },
  });
}
