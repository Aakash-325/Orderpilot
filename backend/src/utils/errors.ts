export type ValidationErrors = Record<string, string[] | undefined>;

/**
 * Operational application error mapped by the centralized Express error handler.
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly errors?: ValidationErrors;

  constructor(
    statusCode: number,
    message: string,
    errors?: ValidationErrors,
  ) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    if (errors !== undefined) {
      this.errors = errors;
    }
  }
}
