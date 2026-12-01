const Shareholder = require("../models/Shareholder");
const Loan = require("../models/Loan");
const CurrentAccount = require("../models/CurrentAccount");

// @desc    Get all shareholders
// @route   GET /api/shareholders
// @access  Public
exports.getShareholders = async (req, res) => {
  try {
    const shareholders = await Shareholder.find();

    const enrichedShareholders = await Promise.all(
      shareholders.map(async (sh) => {
        const activeLoans = await Loan.find({
          "shareholders.shareholder": sh._id,
          status: "Active",
        });

        let activeCapital = 0;
        let projectedProfit = 0;

        // Use for...of to handle async properly within the map
        for (const loan of activeLoans) {
          const contrib = loan.shareholders.find(
            (s) => s.shareholder.toString() === sh._id.toString()
          );

          if (contrib) {
            activeCapital += contrib.contributionAmount;

            // Calculate FUTURE/Projected profit based on PENDING installments only
            // 1. Get all member accounts for this loan
            const memberAccounts = await CurrentAccount.find({
              loan: loan._id,
              accountType: "person",
            });

            // NEW FORMULA Logic
            const numInstallments = loan.numberOfInstallments;
            const monthlyInterest = (loan.interestRate ?? 15) / 100;
            const numShareholders = loan.shareholders.length;
            const totalLoanReturn = (loan.installments || []).reduce(
              (sum, inst) => sum + inst.amount,
              0
            );
            const actualTotalReturn =
              totalLoanReturn || loan.amount * (1 + monthlyInterest * numInstallments);

            const totalLoanCapital =
              actualTotalReturn / (monthlyInterest * numInstallments + 1);
            const totalLoanInterest = actualTotalReturn - totalLoanCapital;

            // Share per shareholder for the whole loan
            const totalInterestPerShareholder =
              totalLoanInterest / numShareholders;

            let loanRemainingInterest = 0;

            if (memberAccounts.length > 0) {
              memberAccounts.forEach((acc) => {
                // Count pending installments
                const pendingInstallments = (acc.installments || []).filter(
                  (i) => i.status !== "paid"
                );

                pendingInstallments.forEach((inst) => {
                  // Fraction of the total return this installment represents
                  const paidSoFar = inst.amountPaid || 0;
                  const remainingAmount = Math.max(0, inst.amount - paidSoFar);
                  const installmentFraction =
                    remainingAmount / actualTotalReturn;

                  // Shareholder Interest from this one person's installment = (TotalInterest/NumSH) * (InstallmentAmount / TotalReturn)
                  loanRemainingInterest +=
                    totalInterestPerShareholder *
                    (remainingAmount / actualTotalReturn);
                });
              });
            } else {
              // Fallback for legacy
              const groupAccount = await CurrentAccount.findOne({
                loan: loan._id,
                accountType: "group",
              });
              if (groupAccount) {
                const pendingInstallments = (
                  groupAccount.installments || []
                ).filter((i) => i.status !== "paid");
                pendingInstallments.forEach((inst) => {
                  const paidSoFar = inst.amountPaid || 0;
                  const remainingAmount = Math.max(0, inst.amount - paidSoFar);
                  loanRemainingInterest +=
                    totalInterestPerShareholder *
                    (remainingAmount / actualTotalReturn);
                });
              }
            }

            projectedProfit += loanRemainingInterest;
          }
        }

        return {
          ...sh.toObject(),
          activeCapital,
          projectedProfit,
        };
      })
    );

    res
      .status(200)
      .json({
        success: true,
        count: enrichedShareholders.length,
        data: enrichedShareholders,
      });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// @desc    Get single shareholder
// @route   GET /api/shareholders/:id
// @access  Public
exports.getShareholder = async (req, res) => {
  try {
    const shareholder = await Shareholder.findById(req.params.id);

    if (!shareholder) {
      return res
        .status(404)
        .json({ success: false, error: "Shareholder not found" });
    }

    res.status(200).json({ success: true, data: shareholder });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// @desc    Create new shareholder
// @route   POST /api/shareholders
// @access  Public
exports.createShareholder = async (req, res) => {
  try {
    const shareholder = await Shareholder.create(req.body);
    res.status(201).json({ success: true, data: shareholder });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

// @desc    Update shareholder
// @route   PUT /api/shareholders/:id
// @access  Public
exports.updateShareholder = async (req, res) => {
  try {
    const shareholder = await Shareholder.findByIdAndUpdate(
      req.params.id,
      req.body,
      {
        new: true,
        runValidators: true,
      }
    );

    if (!shareholder) {
      return res
        .status(404)
        .json({ success: false, error: "Shareholder not found" });
    }

    res.status(200).json({ success: true, data: shareholder });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
};

// @desc    Delete shareholder
// @route   DELETE /api/shareholders/:id
// @access  Public
exports.deleteShareholder = async (req, res) => {
  try {
    const shareholder = await Shareholder.findByIdAndDelete(req.params.id);

    if (!shareholder) {
      return res
        .status(404)
        .json({ success: false, error: "Shareholder not found" });
    }

    res.status(200).json({ success: true, data: {} });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// @desc    Get shareholder account (contributions and future collections)
// @route   GET /api/shareholders/:shareholderId/account
// @access  Private (admin/administrativo)
exports.getShareholderAccount = async (req, res) => {
  try {
    const { shareholderId } = req.params;

    const shareholder = await Shareholder.findById(shareholderId);
    if (!shareholder) {
      return res
        .status(404)
        .json({ success: false, error: "Shareholder not found" });
    }

    // Buscar todos los loans donde este accionista tiene contribuciones
    const loans = await Loan.find({
      "shareholders.shareholder": shareholderId,
    }).populate("group", "name");

    // Construir resumen de contribuciones y cobros futuros
    const contributions = [];
    let totalContributed = 0;

    for (const loan of loans) {
      const contrib = loan.shareholders.find(
        (s) => s.shareholder.toString() === shareholderId
      );

      if (contrib) {
        const loanStatus = loan.status; // Active, Paid, Default
        const groupName = loan.group?.name || "Grupo no encontrado";

        // Calculate profit using NEW FORMULA
        const numInstallments = loan.numberOfInstallments;
        const monthlyInterest = (loan.interestRate ?? 15) / 100;
        const numShareholders = loan.shareholders.length;
        const totalLoanReturn = (loan.installments || []).reduce(
          (sum, inst) => sum + inst.amount,
          0
        );
        const actualTotalReturn =
          totalLoanReturn || loan.amount * (1 + monthlyInterest * numInstallments);

        const totalLoanCapital =
          actualTotalReturn / (monthlyInterest * numInstallments + 1);
        const totalLoanInterest = actualTotalReturn - totalLoanCapital;

        const capital = totalLoanCapital / numShareholders;
        const interest = totalLoanInterest / numShareholders;
        const futureCollection = capital + interest;

        contributions.push({
          loanId: loan._id,
          groupName,
          groupId: loan.group?._id,
          contributionAmount: contrib.contributionAmount,
          capital: capital,
          interest: interest,
          futureCollection,
          loanStatus,
          startDate: loan.startDate,
          numberOfInstallments: loan.numberOfInstallments,
        });

        totalContributed += contrib.contributionAmount;
      }
    }

    const account = {
      _id: shareholder._id,
      fullName: shareholder.fullName,
      dni: shareholder.dni,
      capitalContributed: shareholder.capitalContributed,
      totalContributed,
      numberOfLoans: contributions.length,
      contributions,
      createdAt: shareholder.createdAt,
    };

    res.status(200).json({ success: true, data: account });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

// @desc    Get shareholder profits by date range
// @route   GET /api/shareholders/profits
// @access  Private (admin/administrativo)
exports.getShareholderProfits = async (req, res) => {
  try {
    const { startDate, endDate, type } = req.query;
    const start = startDate ? new Date(startDate) : new Date(0);
    const end = endDate ? new Date(endDate) : new Date();
    if (endDate && endDate.length <= 10) {
      end.setHours(23, 59, 59, 999);
    }

    // 1. Find installments in range
    // 1. Find installments in range
    // NOTE: For 'projected', we want PENDING installments in the range.
    // For 'realized', we want PAID installments in the range.

    const matchStage = {};
    if (type === "projected") {
      matchStage["installments.status"] = { $ne: "paid" }; // Pending or partial
      matchStage["installments.dueDate"] = { $gte: start, $lte: end };
    } else {
      matchStage["installments.status"] = "paid";
      matchStage["installments.paidDate"] = { $gte: start, $lte: end };
    }

    // IMPORTANT: Filter by accountType="person" to avoid double counting Group + Member accounts
    // and because Group Accounts don't update their status in DB (virtualized only).
    matchStage["accountType"] = "person";

    const payments = await CurrentAccount.aggregate([
      { $unwind: "$installments" },
      {
        $match: matchStage, // Filter installments
      },
      {
        $lookup: {
          from: "loans",
          localField: "loan",
          foreignField: "_id",
          as: "loanData",
        },
      },
      {
        $unwind: "$loanData",
      },
      {
        $project: {
          installmentAmount: "$installments.amount",
          amountPaid: "$installments.amountPaid",
          // For projected, we use dueDate. For realized, paidDate.
          relevantDate: { $ifNull: ["$installments.paidDate", "$installments.dueDate"] },
          dueDate: "$installments.dueDate",
          paidDate: "$installments.paidDate",
          status: "$installments.status",
          loan: "$loanData",
          // Calculate Capital vs Interest breakdown
          // Interest = Principal * Rate
          // Installment = Principal + Interest = Principal * (1 + Rate)
          // Therefore Principal (Capital) = Installment / (1 + Rate)
          // And Interest = Installment - Principal
        },
      },
    ]);

    // 2. Calculate profits
    const shareholderProfits = {}; // Map: shareholderId -> { totalProfit, totalCapitalRecovered, details: [] }

    for (const payment of payments) {
      const loan = payment.loan;
      const numInstallments = loan.numberOfInstallments;
      const monthlyInterest = (loan.interestRate ?? 15) / 100;
      const numShareholders = loan.shareholders.length;

      // Calculate Total Loan Return (sum of all group installments)
      const totalLoanReturn = (loan.installments || []).reduce(
        (sum, inst) => sum + inst.amount,
        0
      );
      const actualTotalReturn =
        totalLoanReturn || loan.amount * (1 + monthlyInterest * numInstallments);

      const totalLoanCapital =
        actualTotalReturn / (monthlyInterest * numInstallments + 1);
      const totalLoanInterest = actualTotalReturn - totalLoanCapital;

      let amountToProcess = payment.installmentAmount;

      if (req.query.type === "projected") {
        const paidSoFar = payment.amountPaid || 0;
        amountToProcess = Math.max(0, payment.installmentAmount - paidSoFar);
      }

      const amount = amountToProcess;
      const paymentFraction = amount / actualTotalReturn;

      // Shares per shareholder for this payment
      const capitalSharePerShareholder =
        (totalLoanCapital / numShareholders) * paymentFraction;
      const interestSharePerShareholder =
        (totalLoanInterest / numShareholders) * paymentFraction;

      // Distribute to shareholders
      for (const share of loan.shareholders) {
        const shareholderId = share.shareholder.toString();

        if (!shareholderProfits[shareholderId]) {
          shareholderProfits[shareholderId] = {
            shareholderId,
            totalProfit: 0,
            totalCapitalRecovered: 0,
            details: [],
          };
        }

        shareholderProfits[shareholderId].totalProfit += interestSharePerShareholder;
        shareholderProfits[shareholderId].totalCapitalRecovered += capitalSharePerShareholder;

        shareholderProfits[shareholderId].details.push({
          loanId: loan._id,
          paidDate: payment.paidDate,
          dueDate: payment.dueDate,
          profit: interestSharePerShareholder,
          capitalRecovered: capitalSharePerShareholder,
          installmentAmount: amount / numShareholders, // Share of this specific payment
        });
      }
    }



    // 3. Populate shareholder names
    const result = [];
    for (const id in shareholderProfits) {
      const sh = await Shareholder.findById(id).select("fullName dni");
      if (sh) {
        result.push({
          shareholder: sh,
          totalProfit: shareholderProfits[id].totalProfit,
          totalCapitalRecovered: shareholderProfits[id].totalCapitalRecovered,
          details: shareholderProfits[id].details,
        });
      }
    }

    res.status(200).json({ success: true, count: result.length, data: result });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};
