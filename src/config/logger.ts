export enum LogLevel {
  DEBUG = 'DEBUG',
  INFO = 'INFO',
  WARN = 'WARN',
  ERROR = 'ERROR',
}

class Logger {
  private formatMessage(level: LogLevel, message: string, ...args: any[]): string {
    const timestamp = new Date().toISOString();
    const formattedArgs = args.length
      ? ' ' +
        args
          .map((arg) => (typeof arg === 'object' ? JSON.stringify(arg, null, 2) : String(arg)))
          .join(' ')
      : '';
    return `[${timestamp}] [${level}] [AdminBackend]: ${message}${formattedArgs}`;
  }

  debug(message: string, ...args: any[]): void {
    if (process.env.DEBUG === 'true' || process.env.NODE_ENV === 'development') {
      console.log('\x1b[34m%s\x1b[0m', this.formatMessage(LogLevel.DEBUG, message, ...args));
    }
  }

  info(message: string, ...args: any[]): void {
    console.log('\x1b[32m%s\x1b[0m', this.formatMessage(LogLevel.INFO, message, ...args));
  }

  warn(message: string, ...args: any[]): void {
    console.warn('\x1b[33m%s\x1b[0m', this.formatMessage(LogLevel.WARN, message, ...args));
  }

  error(message: string, ...args: any[]): void {
    console.error('\x1b[31m%s\x1b[0m', this.formatMessage(LogLevel.ERROR, message, ...args));
  }
}

export const logger = new Logger();
