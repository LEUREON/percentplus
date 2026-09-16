const fs = require('fs');
const file = "/Users/vyacheslav/Documents/bank scaner crm/apps/crm/app/components/catalog-products-workspace.tsx";
let content = fs.readFileSync(file, 'utf8');

// We will replace the entire "deposit-operations" section.
const newOperationsSection = `
            <section className="catalog-form-section" id="deposit-operations">
              <div className="catalog-form-section__heading">
                <span>03</span>
                <div>
                  <h3>Условия и опции</h3>
                  <p>Настройки капитализации, пополнения, снятия и типов клиентов.</p>
                </div>
              </div>

              <div className="catalog-form-fields catalog-form-fields--four">
                <label>
                  Выплата процентов
                  <select
                    onChange={(event) =>
                      setField("interestPaymentFrequency", event.target.value as ProductFormValues["interestPaymentFrequency"])
                    }
                    value={values.interestPaymentFrequency}
                  >
                    <option value="at_maturity">В конце срока</option>
                    <option value="monthly">Ежемесячно</option>
                    <option value="quarterly">Ежеквартально</option>
                    <option value="annually">Ежегодно</option>
                    <option value="upfront">В начале срока (Авансом)</option>
                  </select>
                </label>
                
                <label>
                  Досрочное расторжение
                  <select
                    onChange={(event) =>
                      setField("earlyTerminationRule", event.target.value as ProductFormValues["earlyTerminationRule"])
                    }
                    value={values.earlyTerminationRule}
                  >
                    <option value="demand_rate">По ставке до востребования</option>
                    <option value="preferential">Льготная ставка</option>
                    <option value="special_conditions">Специальные условия</option>
                    <option value="not_allowed">Не допускается</option>
                    <option value="custom">Особое правило</option>
                  </select>
                </label>
                
                <label>
                  Особые условия расторжения
                  <input
                    onChange={(event) => setField("earlyTerminationText", event.target.value)}
                    placeholder="Например, без потери % после 90 дней"
                    value={values.earlyTerminationText}
                  />
                </label>
                
                <label>
                  Ставка при закрытии, %
                  <input
                    inputMode="decimal"
                    onChange={(event) => setField("earlyTerminationRate", event.target.value)}
                    placeholder="0,01"
                    value={values.earlyTerminationRate}
                  />
                </label>
              </div>

              <div className="catalog-nested-checks">
                {/* Капитализация */}
                <div className="catalog-nested-check-group">
                  <label className="catalog-checkbox-main">
                    <input
                      checked={values.capitalizationAvailable}
                      onChange={(event) => setField("capitalizationAvailable", event.target.checked)}
                      type="checkbox"
                    />
                    Капитализация
                  </label>
                  {values.capitalizationAvailable && (
                    <div className="catalog-nested-check-content">
                      <label>
                        Период капитализации, дней
                        <input
                          type="number"
                          onChange={(event) => setField("capitalizationInterval", event.target.value)}
                          placeholder="Например, 30"
                          value={values.capitalizationInterval}
                        />
                      </label>
                      <label className="catalog-checkbox-sub">
                        <input
                          checked={values.includeCapitalizationInRate}
                          onChange={(event) => setField("includeCapitalizationInRate", event.target.checked)}
                          type="checkbox"
                        />
                        Учитывать в эффективной ставке
                      </label>
                      <label>
                        Особые условия
                        <input
                          onChange={(event) => setField("capitalizationConditionText", event.target.value)}
                          value={values.capitalizationConditionText}
                        />
                      </label>
                      <label className="catalog-checkbox-sub">
                        <input
                          checked={values.capitalizationHasAddl}
                          onChange={(event) => setField("capitalizationHasAddl", event.target.checked)}
                          type="checkbox"
                        />
                        Есть дополнительные условия
                      </label>
                    </div>
                  )}
                </div>

                {/* Пополнение */}
                <div className="catalog-nested-check-group">
                  <label className="catalog-checkbox-main">
                    <input
                      checked={values.replenishmentAvailable}
                      onChange={(event) => setField("replenishmentAvailable", event.target.checked)}
                      type="checkbox"
                    />
                    Возможность пополнения
                  </label>
                  {values.replenishmentAvailable && (
                    <div className="catalog-nested-check-content">
                      <label>
                        Особые условия
                        <input
                          onChange={(event) => setField("replenishmentConditionText", event.target.value)}
                          placeholder="Например, первые 30 дней"
                          value={values.replenishmentConditionText}
                        />
                      </label>
                      <label className="catalog-checkbox-sub">
                        <input
                          checked={values.replenishmentHasAddl}
                          onChange={(event) => setField("replenishmentHasAddl", event.target.checked)}
                          type="checkbox"
                        />
                        Есть дополнительные условия
                      </label>
                    </div>
                  )}
                </div>

                {/* Частичное снятие */}
                <div className="catalog-nested-check-group">
                  <label className="catalog-checkbox-main">
                    <input
                      checked={values.partialWithdrawalAvailable}
                      onChange={(event) => setField("partialWithdrawalAvailable", event.target.checked)}
                      type="checkbox"
                    />
                    Возможность частичного снятия
                  </label>
                  {values.partialWithdrawalAvailable && (
                    <div className="catalog-nested-check-content">
                      <label>
                        Особые условия
                        <input
                          onChange={(event) => setField("partialWithdrawalConditionText", event.target.value)}
                          placeholder="Например, до неснижаемого остатка"
                          value={values.partialWithdrawalConditionText}
                        />
                      </label>
                      <label className="catalog-checkbox-sub">
                        <input
                          checked={values.partialWithdrawalHasAddl}
                          onChange={(event) => setField("partialWithdrawalHasAddl", event.target.checked)}
                          type="checkbox"
                        />
                        Есть дополнительные условия
                      </label>
                    </div>
                  )}
                </div>

                {/* Автопродление */}
                <div className="catalog-nested-check-group">
                  <label className="catalog-checkbox-main">
                    <input
                      checked={values.autoRenewalAvailable}
                      onChange={(event) => setField("autoRenewalAvailable", event.target.checked)}
                      type="checkbox"
                    />
                    Автопродление
                  </label>
                  {values.autoRenewalAvailable && (
                    <div className="catalog-nested-check-content">
                      <label>
                        Особые условия
                        <input
                          onChange={(event) => setField("autoRenewalConditionText", event.target.value)}
                          value={values.autoRenewalConditionText}
                        />
                      </label>
                      <label className="catalog-checkbox-sub">
                        <input
                          checked={values.autoRenewalHasAddl}
                          onChange={(event) => setField("autoRenewalHasAddl", event.target.checked)}
                          type="checkbox"
                        />
                        Есть дополнительные условия
                      </label>
                    </div>
                  )}
                </div>
              </div>

              <div className="catalog-form-section__heading" style={{ marginTop: "2rem" }}>
                <div>
                  <h3>Типы клиентов и показы</h3>
                </div>
              </div>

              <div className="catalog-nested-checks">
                <div className="catalog-nested-check-group">
                  <label className="catalog-checkbox-main">
                    <input
                      checked={values.pensionersAllowed}
                      onChange={(event) => setField("pensionersAllowed", event.target.checked)}
                      type="checkbox"
                    />
                    Для пенсионеров
                  </label>
                </div>
                
                <div className="catalog-nested-check-group">
                  <label className="catalog-checkbox-main">
                    <input
                      checked={values.salaryClientsAllowed}
                      onChange={(event) => setField("salaryClientsAllowed", event.target.checked)}
                      type="checkbox"
                    />
                    Для зарплатных клиентов
                  </label>
                </div>

                <div className="catalog-nested-check-group">
                  <label className="catalog-checkbox-main">
                    <input
                      checked={values.premium}
                      onChange={(event) => setField("premium", event.target.checked)}
                      type="checkbox"
                    />
                    Премиум
                  </label>
                  {values.premium && (
                    <div className="catalog-nested-check-content">
                      <label className="catalog-checkbox-sub">
                        <input
                          checked={values.premiumOnly}
                          onChange={(event) => setField("premiumOnly", event.target.checked)}
                          type="checkbox"
                        />
                        Только для премиум
                      </label>
                    </div>
                  )}
                </div>

                <div className="catalog-nested-check-group">
                  <label className="catalog-checkbox-main">
                    <input
                      checked={values.showEffectiveRate}
                      onChange={(event) => setField("showEffectiveRate", event.target.checked)}
                      type="checkbox"
                    />
                    Показывать эффективную ставку на сайте
                  </label>
                </div>
              </div>
            </section>
`;

const startIndex = content.indexOf('<section className="catalog-form-section" id="deposit-operations">');
const endIndex = content.indexOf('<section className="catalog-form-section" id="deposit-conditions">');

if (startIndex !== -1 && endIndex !== -1) {
  content = content.slice(0, startIndex) + newOperationsSection + content.slice(endIndex);
  fs.writeFileSync(file, content);
  console.log("Updated deposit-operations section");
} else {
  console.log("Could not find section markers");
}

