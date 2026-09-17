const fs = require('fs');
let code = fs.readFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', 'utf8');

const newMethods = `
  async listBankLogos(
    query?: string
  ): Promise<import("@bank-scanner/contracts/crm-catalog").CrmListResponse<import("@bank-scanner/contracts/crm-catalog").CrmBankLogoFile>> {
    const db = this.connection.database;
    let baseQuery = db.select().from(bankLogoFiles);
    
    if (query) {
      baseQuery = baseQuery.where(sql\`"original_name" ILIKE \${'%' + query + '%'}\`) as any;
    }
    
    const rows = await baseQuery.orderBy(desc(bankLogoFiles.createdAt)).limit(500);
    
    if (rows.length === 0) return { items: [] };
    
    // Find related banks
    const logoIds = rows.map(r => r.id);
    const related = await db
      .select({ logoFileId: banks.logoFileId, name: banks.name })
      .from(banks)
      .where(inArray(banks.logoFileId, logoIds));
      
    const bankMap = new Map<string, string[]>();
    for (const r of related) {
      if (!r.logoFileId) continue;
      const idStr = r.logoFileId.toString();
      const list = bankMap.get(idStr) || [];
      list.push(r.name);
      bankMap.set(idStr, list);
    }
    
    return {
      items: rows.map((r) => ({
        publicId: r.publicId,
        originalName: r.originalName,
        mimeType: r.mimeType,
        byteSize: r.byteSize,
        width: r.width,
        height: r.height,
        createdAt: r.createdAt.toISOString(),
        relatedBanks: bankMap.get(r.id.toString()) || []
      }))
    };
  }

  async renameBankLogo(publicId: string, newName: string): Promise<void> {
    const rows = await this.connection.database
      .update(bankLogoFiles)
      .set({ originalName: newName })
      .where(eq(bankLogoFiles.publicId, publicId))
      .returning({ id: bankLogoFiles.id });
    if (rows.length === 0) throw new NotFoundException("Bank logo was not found.");
  }

  async deleteBankLogo(publicId: string): Promise<void> {
    await this.connection.database.transaction(async (transaction) => {
      const rows = await transaction
        .select({ id: bankLogoFiles.id })
        .from(bankLogoFiles)
        .where(eq(bankLogoFiles.publicId, publicId))
        .limit(1);
      
      if (rows.length === 0) throw new NotFoundException("Bank logo was not found.");
      const logoId = rows[0].id;
      
      const related = await transaction
        .select({ id: banks.id })
        .from(banks)
        .where(eq(banks.logoFileId, logoId))
        .limit(1);
        
      if (related.length > 0) {
        throw new ConflictException("Невозможно удалить файл: он используется в карточке банка. Сначала удалите логотип из настроек банка.");
      }
      
      await transaction.execute(
        sql\`DELETE FROM "catalog"."bank_logo_file" WHERE "id" = \${logoId}\`
      );
    });
  }

  async listBanks(): Promise<CrmListResponse<CrmBank>> {`;

code = code.replace(`  async listBanks(): Promise<CrmListResponse<CrmBank>> {`, newMethods);
fs.writeFileSync('apps/api/src/crm-catalog/crm-catalog.service.ts', code);
