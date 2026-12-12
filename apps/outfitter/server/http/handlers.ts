import type { NextFunction, Request, Response } from 'express';

export function json(res: Response, data: object, status = 200): void {
  res.status(status).json(data);
}

export function sendError(res: Response, message: string, status = 400): void {
  res.status(status).json({ error: message });
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => void | Promise<void>,
): (req: Request, res: Response, next: NextFunction) => void {
  return (req, res, next) => {
    void Promise.resolve(fn(req, res, next)).catch(next);
  };
}
