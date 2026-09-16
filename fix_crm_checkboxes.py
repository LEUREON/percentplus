import sys

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'r') as f:
    content = f.read()

# Fix replenishment
old_replenishment = """onChange={(event) => setField("replenishmentAvailable", event.target.checked)}"""
new_replenishment = """onChange={(event) => {
                        const checked = event.target.checked;
                        setField("replenishmentAvailable", checked);
                        if (!checked) {
                          setField("replenishmentHasAddl", false);
                          setField("replenishmentConditionText", "");
                        }
                      }}"""
content = content.replace(old_replenishment, new_replenishment)

# Fix partial withdrawal
old_partial = """onChange={(event) => setField("partialWithdrawalAvailable", event.target.checked)}"""
new_partial = """onChange={(event) => {
                        const checked = event.target.checked;
                        setField("partialWithdrawalAvailable", checked);
                        if (!checked) {
                          setField("partialWithdrawalHasAddl", false);
                          setField("partialWithdrawalConditionText", "");
                        }
                      }}"""
content = content.replace(old_partial, new_partial)

# Fix capitalization
old_cap = """onChange={(event) => setField("capitalizationAvailable", event.target.checked)}"""
new_cap = """onChange={(event) => {
                        const checked = event.target.checked;
                        setField("capitalizationAvailable", checked);
                        if (!checked) {
                          setField("capitalizationHasAddl", false);
                          setField("capitalizationConditionText", "");
                          setField("includeCapitalizationInRate", false);
                        }
                      }}"""
content = content.replace(old_cap, new_cap)

# Fix auto renewal
old_auto = """onChange={(event) => setField("autoRenewalAvailable", event.target.checked)}"""
new_auto = """onChange={(event) => {
                        const checked = event.target.checked;
                        setField("autoRenewalAvailable", checked);
                        if (!checked) {
                          setField("autoRenewalHasAddl", false);
                          setField("autoRenewalConditionText", "");
                        }
                      }}"""
content = content.replace(old_auto, new_auto)

# Fix featurePresentation fallback
old_fallback = '["interest_payment", "replenishment", "partial_withdrawal", "minimum_amount"].includes('
new_fallback = '["interest_payment", "replenishment", "partial_withdrawal", "minimum_amount", "capitalization", "auto_renewal"].includes('
content = content.replace(old_fallback, new_fallback)

with open('/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx', 'w') as f:
    f.write(content)
