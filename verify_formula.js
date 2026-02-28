const testLoan = {
    amount: 1000,
    numberOfInstallments: 2,
    interestRate: 15,
    shareholders: [{}, {}], // 2 shareholders
    installments: [
        { amount: 650 },
        { amount: 650 }
    ]
};

const totalLoanReturn = testLoan.installments.reduce((sum, inst) => sum + inst.amount, 0);
const numInstallments = testLoan.numberOfInstallments;
const numShareholders = testLoan.shareholders.length;

// Formula
const totalLoanCapital = totalLoanReturn / (0.15 * numInstallments + 1);
const totalLoanInterest = totalLoanReturn - totalLoanCapital;

console.log("Total Loan Return:", totalLoanReturn);
console.log("Total Loan Capital (Formula):", totalLoanCapital);
console.log("Total Loan Interest (Formula):", totalLoanInterest);

const capitalPerShareholder = totalLoanCapital / numShareholders;
const interestPerShareholder = totalLoanInterest / numShareholders;

console.log("Capital per Shareholder:", capitalPerShareholder);
console.log("Interest per Shareholder:", interestPerShareholder);

// Simulation of 1 person payment (e.g. 1 installment of 1 member)
// If there are 2 members, each pays 325 per installment.
const memberPayment = 325;
const paymentFraction = memberPayment / totalLoanReturn;

const capShare = (totalLoanCapital / numShareholders) * paymentFraction;
const intShare = (totalLoanInterest / numShareholders) * paymentFraction;

console.log("\nSimulating 1 payment of 325 (of 1300 total):");
console.log("Capital Share of this payment:", capShare);
console.log("Interest Share of this payment:", intShare);
console.log("Total Shareholder portion:", capShare + intShare);

// Verify totals
const totalCap = capShare * 4; // 2 members * 2 installments
const totalInt = intShare * 4;
console.log("\nTotal over 4 payments (2 members * 2 installments):");
console.log("Total Capital per Shareholder:", totalCap);
console.log("Total Interest per Shareholder:", totalInt);
