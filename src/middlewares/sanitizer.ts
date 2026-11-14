import { Request, Response, NextFunction } from 'express';

const FORBIDDEN_PROTOTYPE_KEYS = ['__proto__', 'constructor', 'prototype'];

/**
 * Recursively scans and purges prototype pollution keys and MongoDB operator injections.
 */
export function sanitizeInput(value: any): any {
  if (value === null || value === undefined) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeInput(item));
  }

  if (typeof value === 'object' && value.constructor === Object) {
    const cleanObj: Record<string, any> = {};

    for (const [key, val] of Object.entries(value)) {
      // 1. Prototype pollution defense: Disallow __proto__, constructor, prototype
      if (FORBIDDEN_PROTOTYPE_KEYS.includes(key)) {
        continue;
      }

      // 2. NoSQL injection defense: Disallow keys starting with '$'
      if (key.startsWith('$')) {
        continue;
      }

      // 3. Recurse into child properties
      cleanObj[key] = sanitizeInput(val);
    }

    return cleanObj;
  }

  if (typeof value === 'string') {
    // Strip malicious script injection blocks and javascript: protocol vectors
    return value
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/javascript:\s*[^"']*/gi, '');
  }

  return value;
}

/**
 * Express middleware that sanitizes req.body, req.query, and req.params
 * to defend against NoSQL Operator Injection, Prototype Pollution, and script execution.
 */
export function securitySanitizer(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeInput(req.body);
  }

  if (req.query && typeof req.query === 'object') {
    req.query = sanitizeInput(req.query);
  }

  if (req.params && typeof req.params === 'object') {
    req.params = sanitizeInput(req.params);
  }

  next();
}
