const fs = require('fs');
const file = "/Users/vyacheslav/Documents/bank scaner crm/apps/web/app/components/deposit-offer-card.tsx";
let content = fs.readFileSync(file, 'utf8');

const oldFeatureValues = `  const featureValues = {
    auto_renewal: item.offer.autoRenewalAvailable ? "Доступно" : "Нет",
    capitalization: item.offer.capitalizationAvailable ? "Доступно" : "Нет",
    interest_payment: paymentFrequency(item.offer.interestPaymentFrequency),
    partial_withdrawal: item.offer.partialWithdrawalAvailable ? "Доступно" : "Нет",
    replenishment: item.offer.replenishmentAvailable ? "Доступно" : "Нет"
  };`;

const newFeatureValues = `  const featureValues: Record<string, { value: string; warning: boolean }> = {
    auto_renewal: {
      value: !item.offer.autoRenewalAvailable ? "Нет" : (item.offer.autoRenewalConditionText || "Доступно"),
      warning: item.offer.autoRenewalHasAddl
    },
    capitalization: {
      value: !item.offer.capitalizationAvailable ? "Нет" : (item.offer.capitalizationConditionText || "Доступно"),
      warning: item.offer.capitalizationHasAddl
    },
    interest_payment: {
      value: paymentFrequency(item.offer.interestPaymentFrequency),
      warning: false
    },
    partial_withdrawal: {
      value: !item.offer.partialWithdrawalAvailable ? "Нет" : (item.offer.partialWithdrawalConditionText || "Доступно"),
      warning: item.offer.partialWithdrawalHasAddl
    },
    replenishment: {
      value: !item.offer.replenishmentAvailable ? "Нет" : (item.offer.replenishmentConditionText || "Доступно"),
      warning: item.offer.replenishmentHasAddl
    }
  };`;

content = content.replace(oldFeatureValues, newFeatureValues);

const oldDepositFeatureCall = `<DepositFeature
              borderColor={feature.borderColor}
              icon={feature.icon}
              key={feature.key}
              label={feature.label}
              value={featureValues[feature.key]}
            />`;

const newDepositFeatureCall = `<DepositFeature
              borderColor={feature.borderColor}
              icon={feature.icon}
              key={feature.key}
              label={feature.label}
              value={featureValues[feature.key]?.value ?? "—"}
              warning={featureValues[feature.key]?.warning ?? false}
            />`;

content = content.replace(oldDepositFeatureCall, newDepositFeatureCall);

const oldDepositFeatureDef = `function DepositFeature({
  icon,
  label,
  borderColor,
  value
}: {
  borderColor: string;
  icon: SystemIconName;
  label: string;
  value: string;
}) {
  return (
    <div
      className={\`deposit-feature\${value === "Нет" ? " is-unavailable" : ""}\`}
      style={customBorder(borderColor, DEFAULT_FEATURE_BORDER)}
    >
      <span>
        <SystemIcon name={icon} />
      </span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </div>
  );
}`;

const newDepositFeatureDef = `function DepositFeature({
  icon,
  label,
  borderColor,
  value,
  warning = false
}: {
  borderColor: string;
  icon: SystemIconName;
  label: string;
  value: string;
  warning?: boolean;
}) {
  return (
    <div
      className={\`deposit-feature\${value === "Нет" ? " is-unavailable" : ""}\${warning ? " is-warning" : ""}\`}
      style={customBorder(borderColor, DEFAULT_FEATURE_BORDER)}
    >
      <span>
        <SystemIcon name={warning ? "warning" : icon} />
      </span>
      <div>
        <small>{label}</small>
        <strong>{value}</strong>
      </div>
    </div>
  );
}`;

content = content.replace(oldDepositFeatureDef, newDepositFeatureDef);

fs.writeFileSync(file, content);
console.log("Updated deposit-offer-card for features");
