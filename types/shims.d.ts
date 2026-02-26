declare module 'cloudinary' {
  export const v2: any;
}

declare module '@prisma/client' {
  export class PrismaClient {
    constructor(...args: any[]);
    [key: string]: any;
  }
}
