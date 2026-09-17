const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', 'utf8');

// Wrap listCommonFiles body in try/catch safely
const oldMethod = `async listCommonFiles(query?: string): Promise<import("@bank-scanner/contracts/crm-catalog").CrmListResponse<import("@bank-scanner/contracts/crm-catalog").CrmCommonFile>> {
    const db = this.connection.database;
    let baseQuery = db.select().from(commonFiles);
    if (query) {
      baseQuery = baseQuery.where(ilike(commonFiles.originalName, '%' + query + '%')) as any;
    }
    const rows = await baseQuery.orderBy(desc(commonFiles.createdAt)).limit(500);
    return {
      items: rows.map(r => ({
        publicId: r.publicId,
        originalName: r.originalName,
        mimeType: r.mimeType,
        byteSize: r.byteSize,
        createdAt: r.createdAt.toISOString()
      }))
    };
  }`;

const newMethod = `async listCommonFiles(query?: string): Promise<import("@bank-scanner/contracts/crm-catalog").CrmListResponse<import("@bank-scanner/contracts/crm-catalog").CrmCommonFile>> {
    try {
      const db = this.connection.database;
      let baseQuery = db.select().from(commonFiles);
      if (query) {
        baseQuery = baseQuery.where(ilike(commonFiles.originalName, '%' + query + '%')) as any;
      }
      const rows = await baseQuery.orderBy(desc(commonFiles.createdAt)).limit(500);
      return {
        items: rows.map(r => ({
          publicId: r.publicId,
          originalName: r.originalName,
          mimeType: r.mimeType,
          byteSize: r.byteSize,
          createdAt: r.createdAt.toISOString()
        }))
      };
    } catch (err: any) {
      require('fs').writeFileSync('/tmp/api-error.log', err.stack || err.message || String(err));
      throw err;
    }
  }`;

code = code.replace(oldMethod, newMethod);
fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', code);
