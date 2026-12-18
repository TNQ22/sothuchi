/**
 * SỔ THU CHI - DATABASE ENGINE (INDEXEDDB VIA DEXIE)
 * Offline-First Storage with Change-Tracking for Google Drive Sync
 */

/**
 * Trả về ngày hiện tại theo múi giờ của thiết bị (YYYY-MM-DD).
 * Không dùng toISOString() vì nó luôn trả về UTC, gây lệch ngày với UTC+7.
 */
function getLocalDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Trả về timestamp chuẩn hóa (bù trừ lệch giờ thiết bị nếu có đồng bộ với Server riêng)
 */
function getNowTimestamp() {
  if (typeof window !== 'undefined' && typeof window.getSyncedTimestamp === 'function') {
    return window.getSyncedTimestamp();
  }
  return Date.now();
}

const db = new Dexie('SoThuChiDB');
if (typeof window !== 'undefined') window.db = db;

// Define Schema Version 1
db.version(1).stores({
  transactions: '++id, type, categoryId, accountId, toAccountId, amount, date, isDeleted, updatedAt',
  accounts: '++id, name, type, balance, isDeleted, updatedAt',
  categories: '++id, name, type, icon, color, isDeleted, updatedAt',
  debts: '++id, type, personName, originalAmount, remainingAmount, dueDate, accountId, status, isDeleted, updatedAt',
  budgets: '++id, categoryId, month, updatedAt',
  recurring: '++id, title, type, amount, categoryId, accountId, frequency, nextDueDate, updatedAt',
  settings: 'key'
});

// Schema Version 2: Bổ sung Quản lý Sổ Tiết Kiệm, Sổ Tích Lũy, Quản lý Tài Sản
db.version(2).stores({
  transactions: '++id, type, categoryId, accountId, toAccountId, amount, date, isDeleted, updatedAt',
  accounts: '++id, name, type, balance, isDeleted, updatedAt',
  categories: '++id, name, type, icon, color, isDeleted, updatedAt',
  debts: '++id, type, personName, originalAmount, remainingAmount, dueDate, accountId, status, isDeleted, updatedAt',
  budgets: '++id, categoryId, month, updatedAt',
  recurring: '++id, title, type, amount, categoryId, accountId, frequency, nextDueDate, updatedAt',
  settings: 'key',
  // Bảng quản lý sổ tiết kiệm ngân hàng
  savings: '++id, name, bankCode, balance, status, dueDate, isDeleted, updatedAt',
  // Bảng quản lý sổ tích lũy theo mục tiêu
  accumulations: '++id, name, targetAmount, currentAmount, status, isDeleted, updatedAt',
  // Bảng quản lý tài sản (BĐS, Kim loại quý, Ngoại tệ, Tài sản khác)
  assets: '++id, assetType, subType, name, status, includeInNetWorth, isDeleted, updatedAt',
  // Bảng quản lý sổ vay ngân hàng
  loans: '++id, name, bankCode, loanAmount, remainingAmount, status, isDeleted, updatedAt'
});

// Schema Version 3: Bổ sung Quản lý Chuyến đi & Sự kiện, Chia tiền nhóm, tripId trong transactions
db.version(3).stores({
  transactions: '++id, type, categoryId, accountId, toAccountId, amount, date, isDeleted, updatedAt, tripId',
  accounts: '++id, name, type, balance, isDeleted, updatedAt',
  categories: '++id, name, type, icon, color, isDeleted, updatedAt',
  debts: '++id, type, personName, originalAmount, remainingAmount, dueDate, accountId, status, isDeleted, updatedAt',
  budgets: '++id, categoryId, month, updatedAt',
  recurring: '++id, title, type, amount, categoryId, accountId, frequency, nextDueDate, updatedAt',
  settings: 'key',
  savings: '++id, name, bankCode, balance, status, dueDate, isDeleted, updatedAt',
  accumulations: '++id, name, targetAmount, currentAmount, status, isDeleted, updatedAt',
  assets: '++id, assetType, subType, name, status, includeInNetWorth, isDeleted, updatedAt',
  loans: '++id, name, bankCode, loanAmount, remainingAmount, status, isDeleted, updatedAt',
  trips: '++id, name, startDate, endDate, budget, status, isDeleted, updatedAt',
  splits: '++id, tripId, txId, title, totalAmount, paidBy, splitType, status, isDeleted, updatedAt'
});

// Default Seed Categories
const DEFAULT_CATEGORIES = [
  // Chi tiêu (Expense) - Quick items
  { name: 'Ăn uống & Cà phê', type: 'expense', icon: 'utensils', color: '#f43f5e', isQuick: 1 },
  { name: 'Đi chợ & Siêu thị', type: 'expense', icon: 'shopping-cart', color: '#fb7185', isQuick: 1 },
  { name: 'Di chuyển & Xăng', type: 'expense', icon: 'car', color: '#f59e0b', isQuick: 1 },
  { name: 'Hóa đơn & Điện nước', type: 'expense', icon: 'zap', color: '#eab308', isQuick: 1 },
  { name: 'Mua sắm đồ dùng', type: 'expense', icon: 'shopping-bag', color: '#ec4899', isQuick: 1 },
  { name: 'Nhà ở & Tiền thuê', type: 'expense', icon: 'home', color: '#8b5cf6', isQuick: 1 },
  { name: 'Sức khỏe & Y tế', type: 'expense', icon: 'heart-pulse', color: '#10b981', isQuick: 1 },
  { name: 'Giải trí & Phim ảnh', type: 'expense', icon: 'film', color: '#06b6d4', isQuick: 1 },
  { name: 'Giáo dục & Khóa học', type: 'expense', icon: 'graduation-cap', color: '#3b82f6', isQuick: 1 },
  { name: 'Gia đình & Con cái', type: 'expense', icon: 'users', color: '#6366f1', isQuick: 1 },
  // Trả nợ vay ngân hàng (Danh mục hệ thống)
  { name: 'Trả nợ vay ngân hàng', type: 'expense', icon: 'badge-percent', color: '#ef4444', isQuick: 0, isSystem: 1, systemKey: 'loan_repay' },
  { name: 'Chi phí khác', type: 'expense', icon: 'more-horizontal', color: '#64748b', isQuick: 1 },

  // Thu nhập (Income) - Quick items
  { name: 'Lương cố định', type: 'income', icon: 'banknote', color: '#10b981', isQuick: 1 },
  { name: 'Thưởng & Hoa hồng', type: 'income', icon: 'award', color: '#059669', isQuick: 1 },
  { name: 'Lợi nhuận đầu tư', type: 'income', icon: 'trending-up', color: '#0ea5e9', isQuick: 1 },
  { name: 'Thu nhập phụ', type: 'income', icon: 'briefcase', color: '#8b5cf6', isQuick: 0 },
  // Giải ngân khoản vay (Danh mục hệ thống)
  { name: 'Giải ngân khoản vay', type: 'income', icon: 'landmark', color: '#0ea5e9', isQuick: 0, isSystem: 1, systemKey: 'loan_disburse' },
  { name: 'Quà tặng & Cho', type: 'income', icon: 'gift', color: '#ec4899', isQuick: 0 },
  { name: 'Thu nhập khác', type: 'income', icon: 'plus-circle', color: '#64748b', isQuick: 0 }
];

// Default Seed Accounts
const DEFAULT_ACCOUNTS = [
  { name: 'Tiền mặt', type: 'cash', balance: 0, initialBalance: 0, icon: 'wallet', color: '#10b981', order: 0, isShared: 0 },
  { name: 'Ngân hàng', type: 'bank', balance: 0, initialBalance: 0, icon: 'landmark', color: '#4f46e5', order: 1, isShared: 0 },
  { name: 'Ví điện tử', type: 'ewallet', balance: 0, initialBalance: 0, icon: 'smartphone', color: '#ec4899', order: 2, isShared: 0 }
];

// Tự động kiểm tra và gộp tài khoản bị trùng lặp tên & loại (khắc phục nhân đôi trên PWA/Sync)
// TUYỆT ĐỐI KHÔNG GỘP TÀI KHOẢN ĐƯỢC CHIA SẺ (_isSharedItem) VỚI TÀI KHOẢN CÁ NHÂN!
async function deduplicateAccounts() {
  try {
    const allAccounts = await db.accounts.toArray();

    // 1. Phục hồi tài khoản cá nhân nếu từng bị gộp nhầm với tài khoản chia sẻ
    const sharedAccounts = allAccounts.filter(a => a._isSharedItem && !a.isDeleted);
    const deletedPersonal = allAccounts.filter(a => a.isDeleted === 1 && !a._isSharedItem);
    for (const del of deletedPersonal) {
      if (sharedAccounts.some(s => s.name.trim().toLowerCase() === del.name.trim().toLowerCase())) {
        await db.accounts.update(del.id, { isDeleted: 0, updatedAt: Date.now() });
        console.log(`[Deduplicate] Đã phục hồi tài khoản cá nhân bị ghi đè: ${del.name} (ID ${del.id})`);
      }
    }

    // 2. Chỉ lọc và gộp các tài khoản CÁ NHÂN nội bộ (không phải tài khoản chia sẻ)
    const personalAccounts = (await db.accounts.toArray()).filter(a => (!a.isDeleted || a.isDeleted === 0) && !a._isSharedItem);
    const seen = new Map();
    for (const acc of personalAccounts) {
      const key = `${acc.name.trim().toLowerCase()}_${acc.type}`;
      if (!seen.has(key)) {
        seen.set(key, acc);
      } else {
        const existing = seen.get(key);
        // Xác định tài khoản nào có dữ liệu giao dịch hoặc số dư cao hơn
        const existingTxCount = await db.transactions.where('accountId').equals(existing.id).count();
        const currentTxCount = await db.transactions.where('accountId').equals(acc.id).count();

        const existingBal = Math.abs(existing.balance || 0) + Math.abs(existing.initialBalance || 0);
        const currentBal = Math.abs(acc.balance || 0) + Math.abs(acc.initialBalance || 0);

        let keep = existing;
        let remove = acc;
        if (currentTxCount > existingTxCount || (currentTxCount === existingTxCount && currentBal > existingBal)) {
          keep = acc;
          remove = existing;
          seen.set(key, keep);
        }

        // Chuyển toàn bộ giao dịch từ tài khoản trùng sang tài khoản giữ lại
        const removeTxs = await db.transactions.where('accountId').equals(remove.id).toArray();
        for (const tx of removeTxs) {
          await db.transactions.update(tx.id, { accountId: keep.id });
        }
        const removeToTxs = await db.transactions.where('toAccountId').equals(remove.id).toArray();
        for (const tx of removeToTxs) {
          await db.transactions.update(tx.id, { toAccountId: keep.id });
        }
        if (db.debts) {
          const removeDebts = await db.debts.where('accountId').equals(remove.id).toArray();
          for (const d of removeDebts) {
            await db.debts.update(d.id, { accountId: keep.id });
          }
        }

        // Chuyển giao số dư nếu tài khoản giữ lại đang bằng 0
        if ((keep.balance || 0) === 0 && (remove.balance || 0) !== 0) {
          keep.balance = remove.balance;
        }
        if ((keep.initialBalance || 0) === 0 && (remove.initialBalance || 0) !== 0) {
          keep.initialBalance = remove.initialBalance;
        }
        await db.accounts.update(keep.id, {
          balance: keep.balance,
          initialBalance: keep.initialBalance,
          updatedAt: Date.now()
        });

        // Đánh dấu tài khoản trùng là đã xóa
        await db.accounts.update(remove.id, { isDeleted: 1, updatedAt: Date.now() });
        console.log(`[Deduplicate] Đã gộp tài khoản trùng "${remove.name}" (ID ${remove.id}) vào ID ${keep.id}`);
      }
    }
  } catch (err) {
    console.warn('Lỗi khi lọc tài khoản trùng:', err);
  }
}

// Tự động đối soát và tính lại số dư chính xác cho toàn bộ tài khoản từ lịch sử giao dịch
async function recalculateAccountBalances() {
  try {
    const accounts = await db.accounts.where('isDeleted').equals(0).toArray();
    if (!accounts || accounts.length === 0) return;

    const txs = await db.transactions.toArray();
    const debts = db.debts ? await db.debts.toArray() : [];
    const savings = db.savings ? await db.savings.toArray() : [];
    const accumulations = db.accumulations ? await db.accumulations.toArray() : [];
    const assets = db.assets ? await db.assets.toArray() : [];

    for (const acc of accounts) {
      const accId = Number(acc.id);
      
      const accTxs = txs.filter(t => !t.isDeleted && (Number(t.accountId) === accId || Number(t.toAccountId) === accId));
      const accDebts = debts.filter(d => !d.isDeleted && (Number(d.accountId) === accId || (d.records && d.records.some(r => Number(r.accountId) === accId))));
      const accSavings = savings.filter(s => !s.isDeleted && (Number(s.sourceAccountId) === accId || Number(s.targetAccountId) === accId));
      const accAccum = accumulations.filter(a => !a.isDeleted && Number(a.sourceAccountId) === accId);
      const accAssets = assets.filter(x => !x.isDeleted && (Number(x.sourceAccountId) === accId || Number(x.targetAccountId) === accId));

      const hasHistory = (accTxs.length + accDebts.length + accSavings.length + accAccum.length + accAssets.length) > 0;
      
      // Nếu tài khoản hoàn toàn không có bất kỳ lịch sử biến động nào (giao dịch, nợ, tiết kiệm, tích lũy, tài sản)
      // thì số dư thực tế PHẢI là số dư ban đầu (initialBalance) - áp dụng cho CẢ tài khoản cá nhân và tài khoản chia sẻ
      if (!hasHistory) {
        const expectedBal = Number.isFinite(Number(acc.initialBalance)) ? Number(acc.initialBalance) : 0;
        if (acc.balance !== expectedBal) {
          await db.accounts.update(acc.id, { balance: expectedBal, updatedAt: Date.now() });
          console.log(`[BalanceRecalc] Tài khoản "${acc.name}" không có lịch sử biến động, đặt lại số dư về ban đầu: ${acc.balance} -> ${expectedBal}đ`);
        }
        continue;
      }

      let bal = Number(acc.initialBalance || 0);

      // 1. Giao dịch thu, chi, chuyển tiền
      for (const tx of accTxs) {
        const amt = Number(tx.amount || 0);
        const fee = Number(tx.fee || 0);

        if (Number(tx.accountId) === accId) {
          if (tx.type === 'income') {
            bal += (amt - fee);
          } else if (tx.type === 'expense') {
            bal -= (amt + fee);
          } else if (tx.type === 'transfer') {
            bal -= (amt + fee);
          }
        }
        if (tx.type === 'transfer' && Number(tx.toAccountId) === accId) {
          bal += amt;
        }
      }

      // 2. Sổ nợ độc lập (debts)
      for (const d of accDebts) {
        const dAmt = Number(d.originalAmount || 0);
        if (Number(d.accountId) === accId) {
          if (d.type === 'borrow') bal += dAmt;
          else if (d.type === 'lend') bal -= dAmt;
        }
        if (d.records && Array.isArray(d.records)) {
          for (const r of d.records) {
            const rAmt = Number(r.amount || 0);
            if (Number(r.accountId) === accId) {
              if (d.type === 'borrow') bal -= rAmt;
              else if (d.type === 'lend') bal += rAmt;
            }
          }
        }
      }

      // 3. Tiết kiệm (savings)
      for (const s of accSavings) {
        const sAmt = Number(s.initialBalance || s.balance || 0);
        if (Number(s.sourceAccountId) === accId) {
          bal -= sAmt;
        }
        if (s.status === 'settled' && Number(s.targetAccountId) === accId) {
          bal += Number(s.settleAmount || s.balance || 0);
        }
      }

      // 4. Tích lũy (accumulations)
      for (const a of accAccum) {
        const aAmt = Number(a.initialAmount || 0);
        if (Number(a.sourceAccountId) === accId) {
          bal -= aAmt;
        }
      }

      // 5. Tài sản (assets)
      for (const x of accAssets) {
        if (Number(x.sourceAccountId) === accId) {
          bal -= Number(x.totalBuyValue || 0);
        }
        if (x.status === 'sold' && Number(x.targetAccountId) === accId) {
          bal += Number(x.salePrice || 0);
        }
      }

      // Cập nhật lại số dư nếu có chênh lệch
      if (acc.balance !== bal) {
        await db.accounts.update(acc.id, { balance: bal, updatedAt: Date.now() });
        console.log(`[BalanceRecalc] Đã khôi phục số dư cho "${acc.name}": ${acc.balance} -> ${bal}đ`);
      }
    }
  } catch (err) {
    console.warn('Lỗi khi tính lại số dư tài khoản:', err);
  }
}
window.recalculateAccountBalances = recalculateAccountBalances;

// Tự động kiểm tra và khắc phục lỗi bảng mã tiếng Việt (Mojibake UTF-8) nếu cơ sở dữ liệu từng bị lỗi font
async function repairCorruptedVietnameseData() {
  try {
    const MOJIBAKE_MAP = {
      // Tài khoản
      'Tiá» n máº·t': 'Tiền mặt',
      'NgÃ¢n hÃ ng': 'Ngân hàng',
      'VÃ­ Ä‘iá»‡n tá»­': 'Ví điện tử',
      'VÃ­ Äiá»n tá»­': 'Ví điện tử',
      
      // Danh mục chi tiêu
      'Ä‚n uá»‘ng & CÃ  phÃª': 'Ăn uống & Cà phê',
      'Ä i chá»£ & SiÃªu thá»‹': 'Đi chợ & Siêu thị',
      'Di chuyá»ƒn & XÄƒng': 'Di chuyển & Xăng',
      'HÃ³a Ä‘Æ¡n & Ä iá»‡n nÆ°á»›c': 'Hóa đơn & Điện nước',
      'Mua sáº¯m Ä‘á»“ dÃ¹ng': 'Mua sắm đồ dùng',
      'NhÃ  á»Ÿ & Tiá» n thuÃª': 'Nhà ở & Tiền thuê',
      'Sá»©c khá» e & Y táº¿': 'Sức khỏe & Y tế',
      'Giáº£i trÃ­ & Phim áº£nh': 'Giải trí & Phim ảnh',
      'GiÃ¡o dá»¥c & KhÃ³a há» c': 'Giáo dục & Khóa học',
      'Gia Ä‘Ã¬nh & Con cÃ¡i': 'Gia đình & Con cái',
      'Tráº£ ná»£ vay ngÃ¢n hÃ ng': 'Trả nợ vay ngân hàng',
      'Chi phÃ­ khÃ¡c': 'Chi phí khác',

      // Danh mục thu nhập
      'LÆ°Æ¡ng cá»‘ Ä‘á»‹nh': 'Lương cố định',
      'ThÆ°á»Ÿng & Hoa há»“ng': 'Thưởng & Hoa hồng',
      'Lá»£i nhuáº­n Ä‘áº§u tÆ°': 'Lợi nhuận đầu tư',
      'Thu nháº­p phá»¥': 'Thu nhập phụ',
      'Giáº£i ngÃ¢n khoáº£n vay': 'Giải ngân khoản vay',
      'QuÃ  táº·ng & Cho': 'Quà tặng & Cho',
      'Thu nháº­p khÃ¡c': 'Thu nhập khác'
    };

    function fixText(str) {
      if (!str || typeof str !== 'string') return str;
      if (MOJIBAKE_MAP[str]) return MOJIBAKE_MAP[str];
      // Nếu chứa các chuỗi mojibake UTF-8 đặc trưng
      if (/[ÃÄ][-ÿ]|á»|áº|Ä‘|Ä|Æ/.test(str)) {
        try {
          const decoded = decodeURIComponent(escape(str));
          if (decoded && decoded !== str) return decoded;
        } catch (e) {}
      }
      return str;
    }

    // 1. Sửa danh mục
    const categories = await db.categories.toArray();
    for (const cat of categories) {
      const fixedName = fixText(cat.name);
      if (fixedName !== cat.name) {
        await db.categories.update(cat.id, { name: fixedName, updatedAt: Date.now() });
        console.log(`[Repair] Đã sửa danh mục: "${cat.name}" -> "${fixedName}"`);
      }
    }

    // 2. Sửa tài khoản
    const accounts = await db.accounts.toArray();
    for (const acc of accounts) {
      const fixedName = fixText(acc.name);
      if (fixedName !== acc.name) {
        await db.accounts.update(acc.id, { name: fixedName, updatedAt: Date.now() });
        console.log(`[Repair] Đã sửa tài khoản: "${acc.name}" -> "${fixedName}"`);
      }
    }

    // 3. Sửa ghi chú giao dịch hệ thống
    const txs = await db.transactions
      .filter(t => t.note && (t.note.includes('Giáº£i ngÃ¢n') || t.note.includes('Tráº£ ná»£')))
      .toArray();
    for (const tx of txs) {
      let fixedNote = tx.note
        .replace(/Giáº£i ngÃ¢n sá»• vay:/g, 'Giải ngân sổ vay:')
        .replace(/Tráº£ ná»£ gá»‘c sá»• vay:/g, 'Trả nợ gốc sổ vay:');
      if (fixedNote !== tx.note) {
        await db.transactions.update(tx.id, { note: fixedNote, updatedAt: Date.now() });
      }
    }
  } catch (err) {
    console.warn('Lỗi khi tự động sửa font tiếng Việt:', err);
  }
}

async function initDatabase() {
  const categoryCount = await db.categories.count();
  if (categoryCount === 0) {
    const now = Date.now();
    await db.categories.bulkAdd(DEFAULT_CATEGORIES.map(c => ({ ...c, isDeleted: 0, updatedAt: now })));
  } else {
    // Ensure existing categories have isQuick initialized
    const cats = await db.categories.where('isDeleted').equals(0).toArray();
    const hasQuick = cats.some(c => c.isQuick !== undefined);
    if (!hasQuick) {
      const now = Date.now();
      for (let i = 0; i < cats.length; i++) {
        await db.categories.update(cats[i].id, { isQuick: i < 14 ? 1 : 0, updatedAt: now });
      }
    }
  }

  const activePersonalAccounts = (await db.accounts.toArray()).filter(a => !a.isDeleted && !a._isSharedItem);
  if (activePersonalAccounts.length === 0) {
    const now = Date.now();
    for (let index = 0; index < DEFAULT_ACCOUNTS.length; index++) {
      const def = DEFAULT_ACCOUNTS[index];
      const existing = (await db.accounts.toArray()).find(a => !a._isSharedItem && a.name && a.name.trim().toLowerCase() === def.name.trim().toLowerCase());
      if (existing) {
        await db.accounts.update(existing.id, { isDeleted: 0, deletedAt: null, updatedAt: 1, restoredAt: 0 });
      } else {
        await db.accounts.add({ ...def, order: def.order ?? index, isDeleted: 0, updatedAt: 1, restoredAt: 0 });
      }
    }
  } else {
    // Tự động kiểm tra và khởi tạo order tuần tự nếu có tài khoản thiếu order
    try {
      const allAccs = await db.accounts.where('isDeleted').equals(0).toArray();
      const needsOrder = allAccs.some(a => a.order === undefined || a.order === null);
      if (needsOrder) {
        allAccs.sort((a, b) => (a.order ?? a.id) - (b.order ?? b.id));
        const now = Date.now();
        for (let i = 0; i < allAccs.length; i++) {
          if (allAccs[i].order !== i) {
            await db.accounts.update(allAccs[i].id, { order: i, updatedAt: now });
          }
        }
      }
    } catch (e) {
      console.warn('Init accounts order error:', e);
    }
    // Tự động chuyển đổi tên và reset số dư ban đầu mẫu về 0đ cho các tài khoản mặc định
    const defaultAccountsToReset = [
      { oldNames: ['MoMo / ZaloPay', 'Momo / ZaloPay', 'Ví điện tử'], oldInit: 500000, newName: 'Ví điện tử' },
      { oldNames: ['Ngân hàng', 'Tài khoản Ngân hàng'], oldInit: 12500000, newName: 'Ngân hàng' },
      { oldNames: ['Tiền mặt'], oldInit: 1500000, newName: 'Tiền mặt' }
    ];
    for (const item of defaultAccountsToReset) {
      for (const n of item.oldNames) {
        const acc = await db.accounts.where('name').equals(n).first();
        if (acc) {
          const updatePayload = { updatedAt: Date.now() };
          if (acc.name !== item.newName) {
            updatePayload.name = item.newName;
          }
          if (acc.initialBalance === item.oldInit) {
            updatePayload.initialBalance = 0;
            updatePayload.balance = Math.max(0, (acc.balance || 0) - item.oldInit);
          }
          if (Object.keys(updatePayload).length > 1 || updatePayload.name) {
            await db.accounts.update(acc.id, updatePayload);
          }
        }
      }
    }

    // Chuẩn hóa cờ isShared cho các tài khoản cũ chưa có giá trị
    try {
      const allAccs = await db.accounts.where('isDeleted').equals(0).toArray();
      for (const a of allAccs) {
        if (a.isShared === undefined || a.isShared === null) {
          await db.accounts.update(a.id, { isShared: 0, updatedAt: Date.now() });
        }
      }
    } catch (e) {
      console.warn('Init accounts isShared error:', e);
    }
  }

  // Đảm bảo khởi tạo 2 danh mục hệ thống cho sổ vay và khóa bảo vệ
  const { disburseCat, repayCat } = await getLoanSystemCategories();

  // Tự động kiểm tra và bù giao dịch giải ngân cho các sổ vay đã có tài khoản nhận nhưng chưa có ghi chú thu chi
  if (db.loans) {
    try {
      const activeLoans = await db.loans.where('isDeleted').equals(0).toArray();
      for (const l of activeLoans) {
        if (l.disbursementAccountId && l.loanAmount > 0) {
          const existingTx = await db.transactions
            .filter(t => t.loanId === l.id && t.loanAction === 'disburse' && !t.isDeleted)
            .first();
          if (!existingTx) {
            const acc = await db.accounts.get(Number(l.disbursementAccountId));
            if (acc) {
              const nowTs = Date.now();
              await db.transactions.add({
                type: 'income',
                categoryId: disburseCat ? disburseCat.id : null,
                amount: l.loanAmount,
                fee: 0,
                accountId: acc.id,
                toAccountId: null,
                date: l.startDate || getLocalDateStr(),
                time: '09:00',
                note: `Giải ngân sổ vay: ${l.name}`,
                excludeFromReport: l.excludeFromReport ? 1 : 0,
                images: [],
                loanId: l.id,
                loanAction: 'disburse',
                isDeleted: 0,
                createdAt: nowTs,
                updatedAt: nowTs
              });
            }
          } else if (!existingTx.categoryId && disburseCat) {
            await db.transactions.update(existingTx.id, {
              categoryId: disburseCat.id,
              updatedAt: Date.now()
            });
          }
        }
      }

      // Tự động gán categoryId cho các giao dịch trả nợ gốc hiện có nếu chưa có categoryId
      if (repayCat) {
        const repayTxs = await db.transactions
          .filter(t => (t.loanAction === 'repay' || (t.note && t.note.startsWith('Trả nợ gốc sổ vay:'))) && !t.categoryId && !t.isDeleted)
          .toArray();
        for (const rTx of repayTxs) {
          await db.transactions.update(rTx.id, {
            categoryId: repayCat.id,
            updatedAt: Date.now()
          });
        }
      }
    } catch (err) {
      console.warn('Loan disbursement auto-migration notice:', err);
    }
  }

  // Tự động gộp và loại bỏ tài khoản bị nhân đôi (do PWA khởi tạo nhiều lần hoặc do sync)
  await deduplicateAccounts();
  await repairCorruptedVietnameseData();
  await recalculateAccountBalances();

  // Seed default settings if empty
  const theme = await db.settings.get('theme');
  if (!theme) await db.settings.put({ key: 'theme', value: 'dark' });

  const privacy = await db.settings.get('privacyMode');
  if (!privacy) await db.settings.put({ key: 'privacyMode', value: false });

  const currency = await db.settings.get('currency');
  if (!currency) await db.settings.put({ key: 'currency', value: 'VND' });

  const budgetMode = await db.settings.get('budget_mode');
  if (!budgetMode) await db.settings.put({ key: 'budget_mode', value: 'detailed' });
}

// Sinh ID dạng số duy nhất toàn cầu dựa trên microsecond để chống xung đột ID giữa các trình duyệt/thiết bị
function generateUniqueId() {
  return getNowTimestamp() * 1000 + Math.floor(Math.random() * 1000);
}
window.generateUniqueId = generateUniqueId;

// Transaction operations with automatic balance recalculation
async function addTransaction(data) {
  const now = getNowTimestamp();
  const currentTime = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false });
  const fee = Number(data.fee) || 0;
  const tx = {
    ...data,
    id: data.id || generateUniqueId(),
    amount: Number(data.amount),
    fee: fee,
    accountId: Number(data.accountId),
    toAccountId: data.toAccountId ? Number(data.toAccountId) : null,
    categoryId: data.categoryId ? Number(data.categoryId) : null,
    date: data.date || getLocalDateStr(),
    time: data.time || currentTime,
    isDeleted: 0,
    updatedAt: now
  };

  // Tự động nhận diện và gắn metadata nếu giao dịch thuộc tài khoản được chia sẻ (Shared Account)
  let sharedAcc = null;
  try {
    const targetAcc = await db.accounts.get(tx.accountId);
    if (targetAcc && targetAcc._isSharedItem && targetAcc._sharedRole !== 'editor') {
      throw new Error(`Tài khoản "${targetAcc.name}" chỉ có quyền xem, không thể ghi giao dịch!`);
    }
    if (targetAcc && targetAcc._isSharedItem && targetAcc._needsPassword === 1) {
      throw new Error(`Tài khoản "${targetAcc.name}" đang bị mã hoá. Vui lòng nhập mật khẩu mã hoá trong menu trước khi ghi chép!`);
    }
    const toAcc = tx.toAccountId ? await db.accounts.get(tx.toAccountId) : null;
    if (toAcc && toAcc._isSharedItem && toAcc._sharedRole !== 'editor') {
      throw new Error(`Tài khoản nhận "${toAcc.name}" chỉ có quyền xem, không thể ghi giao dịch!`);
    }
    if (toAcc && toAcc._isSharedItem && toAcc._needsPassword === 1) {
      throw new Error(`Tài khoản nhận "${toAcc.name}" đang bị mã hoá. Vui lòng nhập mật khẩu mã hoá trong menu trước khi ghi chép!`);
    }
    sharedAcc = (targetAcc && targetAcc._isSharedItem) ? targetAcc : (toAcc && toAcc._isSharedItem ? toAcc : null);
    const uProfile = window.serverSyncService?.userProfile || window.googleDriveService?.userProfile || window.dropboxService?.userProfile;
    const uName = (uProfile?.name && uProfile.name.trim()) || (uProfile?.email && uProfile.email.trim()) || '';
    const uEmail = (uProfile?.email || '').trim();

    if (sharedAcc) {
      tx._isSharedItem = true;
      tx._shareId = sharedAcc._shareId;
      tx._remoteId = sharedAcc._remoteId;
      if (!tx._remoteTxId) tx._remoteTxId = tx.id;
      if (tx.recordedByOther === undefined) {
        tx.recordedByOther = 1;
      }
      if (!tx.createdBy) {
        tx.createdBy = uName || 'Thành viên';
        tx.createdByEmail = uEmail;
      }
    } else {
      if (tx.recordedByOther === undefined) {
        tx.recordedByOther = 0;
      }
      if (!tx.createdBy && (uName || uEmail)) {
        tx.createdBy = uName;
        tx.createdByEmail = uEmail;
      }
    }

    if (tx.categoryId) {
      const c = await db.categories.get(tx.categoryId);
      if (c) {
        tx.categoryName = c.name;
        tx.categoryIcon = c.icon;
        tx.categoryColor = c.color;
      }
    }
  } catch (err) {
    if (err.message && (err.message.includes('chỉ có quyền xem') || err.message.includes('mã hoá'))) {
      throw err;
    }
  }

  // If user checked "Đi vay để trả khoản này", create linked borrow debt record
  if (data.isBorrowed && data.borrowPerson) {
    await addDebt({
      type: 'borrow',
      personName: data.borrowPerson.trim(),
      originalAmount: tx.amount,
      dueDate: data.borrowDueDate || null,
      accountId: tx.accountId,
      note: `Vay để chi trả: ${data.note || 'Khoản chi'}`
    });
  }

  await db.transaction('rw', db.transactions, db.accounts, async () => {
    // Add transaction
    await db.transactions.add(tx);

    // Update account balances
    if (tx.type === 'expense') {
      const acc = await db.accounts.get(tx.accountId);
      if (acc) {
        await db.accounts.update(acc.id, { balance: acc.balance - (tx.amount + fee), updatedAt: now });
      }
    } else if (tx.type === 'income') {
      const acc = await db.accounts.get(tx.accountId);
      if (acc) {
        await db.accounts.update(acc.id, { balance: acc.balance + (tx.amount - fee), updatedAt: now });
      }
    } else if (tx.type === 'transfer' && tx.toAccountId) {
      const fromAcc = await db.accounts.get(tx.accountId);
      const toAcc = await db.accounts.get(tx.toAccountId);
      if (fromAcc) await db.accounts.update(fromAcc.id, { balance: fromAcc.balance - (tx.amount + fee), updatedAt: now });
      if (toAcc) await db.accounts.update(toAcc.id, { balance: toAcc.balance + tx.amount, updatedAt: now });
    }
  });

  // Cập nhật ngay bản chiếu chia sẻ nếu giao dịch thuộc tài khoản chia sẻ hoặc tài khoản sở hữu đang chia sẻ
  try {
    if (sharedAcc && sharedAcc._shareId) {
      if (sharedAcc._sharedService === 'google-drive') {
        if (window.googleDriveService && typeof window.googleDriveService.pushReceivedSharedItemTransactions === 'function' && window.googleDriveService.autoSync !== false) {
          window.googleDriveService.pushReceivedSharedItemTransactions(sharedAcc._shareId).catch(err => {
            console.warn('[addTransaction] Error pushing Drive shared item tx:', err);
          });
        }
      } else if (window.serverSyncService && typeof window.serverSyncService.pushReceivedSharedItemTransactions === 'function' && window.serverSyncService.autoSync !== false) {
        window.serverSyncService.pushReceivedSharedItemTransactions(sharedAcc._shareId).catch(err => {
          console.warn('[addTransaction] Error pushing Server shared item tx:', err);
        });
      }
    } else {
      const accId = tx.accountId;
      const toAccId = tx.toAccountId;
      const ownedSetting = await db.settings.get('syncOwnedSharedProjections');
      if (ownedSetting && Array.isArray(ownedSetting.value)) {
        const relevant = ownedSetting.value.filter(s =>
          s.itemType === 'account' && (String(s.itemId) === String(accId) || (toAccId && String(s.itemId) === String(toAccId)))
        );
        for (const s of relevant) {
          if (s.service === 'google-drive' || (!s.service && window.googleDriveService?.isConnected)) {
            if (window.googleDriveService && typeof window.googleDriveService.projectAndPushItem === 'function' && window.googleDriveService.autoSync !== false && window.googleDriveService.isConnected) {
              const currentKey = s.shareKey || (await window.googleDriveService.getItemShareKey(`${s.itemType}_${s.itemId}`));
              window.googleDriveService.projectAndPushItem(s.itemType, s.itemId, currentKey).catch(() => {});
            }
          }
          if (!s.service || s.service === 'server') {
            if (window.serverSyncService && typeof window.serverSyncService.projectAndPushItem === 'function' && window.serverSyncService.isConnected && window.serverSyncService.autoSync !== false) {
              const currentKey = s.shareKey || (await window.serverSyncService.getItemShareKey(`${s.itemType}_${s.itemId}`));
              window.serverSyncService.projectAndPushItem(s.itemType, s.itemId, currentKey).catch(() => {});
            }
          }
        }
      }
    }
  } catch (syncProjErr) {
    console.warn('[addTransaction] Error syncing projection:', syncProjErr);
  }

  // Trigger sync if enabled
  triggerAutoSync();
}

async function deleteTransaction(txId, options = {}) {
  const now = getNowTimestamp();
  let deletedTx = null;
  await db.transaction('rw', db.transactions, db.accounts, async () => {
    let tx = null;
    const numId = Number(txId);
    if (!isNaN(numId)) {
      tx = await db.transactions.get(numId);
    }
    if (!tx && typeof txId === 'string') {
      tx = await db.transactions.get(txId);
    }
    if (!tx && txId !== undefined && txId !== null) {
      const allTxs = await db.transactions.toArray();
      tx = allTxs.find(t => String(t.id) === String(txId));
    }
    if (!tx || tx.isDeleted) return;
    deletedTx = tx;

    // Giao dịch thuộc Sổ Vay Ngân Hàng phải được quản lý và xóa thông qua Sổ Vay
    if (tx.loanId) {
      throw new Error('Giao dịch thuộc Sổ Vay Ngân Hàng, không thể xóa trực tiếp! Vui lòng quản lý trong mục Sổ Vay.');
    }

    const fee = Number(tx.fee) || 0;

    // Rollback account balance
    if (tx.type === 'expense') {
      const acc = await db.accounts.get(Number(tx.accountId));
      if (acc) await db.accounts.update(acc.id, { balance: acc.balance + (tx.amount + fee), updatedAt: now });
    } else if (tx.type === 'income') {
      const acc = await db.accounts.get(Number(tx.accountId));
      if (acc) await db.accounts.update(acc.id, { balance: acc.balance - (tx.amount - fee), updatedAt: now });
    } else if (tx.type === 'transfer' && tx.toAccountId) {
      const fromAcc = await db.accounts.get(Number(tx.accountId));
      const toAcc = await db.accounts.get(Number(tx.toAccountId));
      if (fromAcc) await db.accounts.update(fromAcc.id, { balance: fromAcc.balance + (tx.amount + fee), updatedAt: now });
      if (toAcc) await db.accounts.update(toAcc.id, { balance: toAcc.balance - tx.amount, updatedAt: now });
    }

    // Soft delete for sync capability with audit annotations
    await db.transactions.update(tx.id, {
      isDeleted: 1,
      deletedAt: now,
      deletedSource: options.source || 'local',
      deletedReason: options.reason || 'Xóa thủ công trên thiết bị này',
      updatedAt: now
    });
  });

  if (typeof recalculateAccountBalances === 'function') {
    await recalculateAccountBalances();
  }

  // Cập nhật ngay bản chiếu chia sẻ nếu giao dịch thuộc tài khoản đang chia sẻ
  if (deletedTx) {
    try {
      if (deletedTx._isSharedItem && deletedTx._shareId) {
        if (deletedTx._sharedService === 'google-drive') {
          if (window.googleDriveService && typeof window.googleDriveService.pushReceivedSharedItemTransactions === 'function' && window.googleDriveService.autoSync !== false) {
            window.googleDriveService.pushReceivedSharedItemTransactions(deletedTx._shareId).catch(() => {});
          }
        } else if (window.serverSyncService && typeof window.serverSyncService.pushReceivedSharedItemTransactions === 'function' && window.serverSyncService.autoSync !== false) {
          window.serverSyncService.pushReceivedSharedItemTransactions(deletedTx._shareId).catch(() => {});
        }
      } else {
        const accId = deletedTx.accountId;
        const toAccId = deletedTx.toAccountId;
        const ownedSetting = await db.settings.get('syncOwnedSharedProjections');
        if (ownedSetting && Array.isArray(ownedSetting.value)) {
          const relevant = ownedSetting.value.filter(s =>
            s.itemType === 'account' && (String(s.itemId) === String(accId) || (toAccId && String(s.itemId) === String(toAccId)))
          );
          for (const s of relevant) {
            if (s.service === 'google-drive' || (!s.service && window.googleDriveService?.isConnected)) {
              if (window.googleDriveService && typeof window.googleDriveService.projectAndPushItem === 'function' && window.googleDriveService.autoSync !== false && window.googleDriveService.isConnected) {
                const currentKey = s.shareKey || (await window.googleDriveService.getItemShareKey(`${s.itemType}_${s.itemId}`));
                window.googleDriveService.projectAndPushItem(s.itemType, s.itemId, currentKey).catch(() => {});
              }
            }
            if (!s.service || s.service === 'server') {
              if (window.serverSyncService && typeof window.serverSyncService.projectAndPushItem === 'function' && window.serverSyncService.isConnected && window.serverSyncService.autoSync !== false) {
                const currentKey = s.shareKey || (await window.serverSyncService.getItemShareKey(`${s.itemType}_${s.itemId}`));
                window.serverSyncService.projectAndPushItem(s.itemType, s.itemId, currentKey).catch(() => {});
              }
            }
          }
        }
      }
    } catch (e) {
      console.warn('[deleteTransaction] Error pushing projection update:', e);
    }
  }

  triggerAutoSync();
}

/**
 * Khôi phục giao dịch từ Thùng rác (Recycle Bin)
 */
async function restoreTransaction(txId) {
  const now = getNowTimestamp();
  let restoredTx = null;
  await db.transaction('rw', db.transactions, db.accounts, async () => {
    let tx = null;
    const numId = Number(txId);
    if (!isNaN(numId)) tx = await db.transactions.get(numId);
    if (!tx && typeof txId === 'string') tx = await db.transactions.get(txId);
    if (!tx && txId !== undefined && txId !== null) {
      const allTxs = await db.transactions.toArray();
      tx = allTxs.find(t => String(t.id) === String(txId));
    }
    if (!tx || !tx.isDeleted) return;
    restoredTx = { ...tx };

    const fee = Number(tx.fee) || 0;

    // Phục hồi lại số dư tài khoản tương ứng, tự động phục hồi tài khoản nếu tài khoản đang ở thùng rác
    if (tx.type === 'expense') {
      const acc = await db.accounts.get(Number(tx.accountId));
      if (acc) {
        const updates = { balance: acc.balance - (tx.amount + fee), updatedAt: now };
        if (acc.isDeleted) {
          updates.isDeleted = 0;
          updates.deletedAt = null;
          restoredTx._accountRestored = true;
          restoredTx._accountName = acc.name;
        }
        await db.accounts.update(acc.id, updates);
      }
    } else if (tx.type === 'income') {
      const acc = await db.accounts.get(Number(tx.accountId));
      if (acc) {
        const updates = { balance: acc.balance + (tx.amount - fee), updatedAt: now };
        if (acc.isDeleted) {
          updates.isDeleted = 0;
          updates.deletedAt = null;
          restoredTx._accountRestored = true;
          restoredTx._accountName = acc.name;
        }
        await db.accounts.update(acc.id, updates);
      }
    } else if (tx.type === 'transfer' && tx.toAccountId) {
      const fromAcc = await db.accounts.get(Number(tx.accountId));
      const toAcc = await db.accounts.get(Number(tx.toAccountId));
      if (fromAcc) {
        const updates = { balance: fromAcc.balance - (tx.amount + fee), updatedAt: now };
        if (fromAcc.isDeleted) {
          updates.isDeleted = 0;
          updates.deletedAt = null;
          restoredTx._accountRestored = true;
          restoredTx._accountName = fromAcc.name;
        }
        await db.accounts.update(fromAcc.id, updates);
      }
      if (toAcc) {
        const updates = { balance: toAcc.balance + tx.amount, updatedAt: now };
        if (toAcc.isDeleted) {
          updates.isDeleted = 0;
          updates.deletedAt = null;
          restoredTx._accountRestored = true;
          restoredTx._accountName = (restoredTx._accountName ? restoredTx._accountName + ', ' : '') + toAcc.name;
        }
        await db.accounts.update(toAcc.id, updates);
      }
    }

    // Đánh dấu phục hồi
    await db.transactions.update(tx.id, {
      isDeleted: 0,
      restoredAt: now,
      deletedAt: null,
      deletedReason: null,
      deletedSource: null,
      updatedAt: now
    });
  });

  if (typeof recalculateAccountBalances === 'function') {
    await recalculateAccountBalances();
  }

  if (typeof triggerAutoSync === 'function') {
    triggerAutoSync();
  }

  return restoredTx;
}
window.restoreTransaction = restoreTransaction;

/**
 * Xóa vĩnh viễn 1 giao dịch khỏi Thùng rác
 */
async function permanentlyDeleteTransaction(txId) {
  const numId = Number(txId);
  const targetId = isNaN(numId) ? txId : numId;
  await db.transactions.delete(targetId);
  if (typeof triggerAutoSync === 'function') triggerAutoSync();
}
window.permanentlyDeleteTransaction = permanentlyDeleteTransaction;

/**
 * Khôi phục tài khoản từ Thùng rác
 */
async function restoreAccount(accId) {
  const now = getNowTimestamp();
  let acc = null;
  const numId = Number(accId);
  if (!isNaN(numId)) acc = await db.accounts.get(numId);
  if (!acc && typeof accId === 'string') acc = await db.accounts.get(accId);
  if (!acc && accId !== undefined && accId !== null) {
    const all = await db.accounts.toArray();
    acc = all.find(a => String(a.id) === String(accId));
  }
  if (!acc || !acc.isDeleted) return null;

  await db.accounts.update(acc.id, {
    isDeleted: 0,
    restoredAt: now,
    deletedAt: null,
    deletedReason: null,
    deletedSource: null,
    updatedAt: now
  });

  if (typeof recalculateAccountBalances === 'function') {
    await recalculateAccountBalances();
  }
  if (typeof triggerAutoSync === 'function') {
    triggerAutoSync();
  }
  return acc;
}
window.restoreAccount = restoreAccount;

/**
 * Xóa vĩnh viễn tài khoản khỏi Thùng rác
 */
async function permanentlyDeleteAccount(accId) {
  const numId = Number(accId);
  const targetId = isNaN(numId) ? accId : numId;
  await db.accounts.delete(targetId);
  if (typeof triggerAutoSync === 'function') triggerAutoSync();
}
window.permanentlyDeleteAccount = permanentlyDeleteAccount;

/**
 * Dọn sạch toàn bộ thùng rác (cả giao dịch và tài khoản)
 */
async function emptyTrash() {
  const deletedTxs = await db.transactions.where('isDeleted').equals(1).toArray();
  for (const t of deletedTxs) {
    await db.transactions.delete(t.id);
  }
  const deletedAccounts = await db.accounts.where('isDeleted').equals(1).toArray();
  for (const a of deletedAccounts) {
    await db.accounts.delete(a.id);
  }
  if (typeof triggerAutoSync === 'function') triggerAutoSync();
  return deletedTxs.length + deletedAccounts.length;
}
window.emptyTrash = emptyTrash;

// Helper đảm bảo danh mục hệ thống cho sổ vay ngân hàng luôn tồn tại và được bảo vệ
async function getLoanSystemCategories() {
  const cats = await db.categories.toArray();

  let disburseCat = cats.find(c => c.systemKey === 'loan_disburse' || c.name === 'Giải ngân khoản vay');
  if (!disburseCat) {
    const now = Date.now();
    const id = await db.categories.add({
      name: 'Giải ngân khoản vay',
      type: 'income',
      icon: 'landmark',
      color: '#0ea5e9',
      isQuick: 0,
      isSystem: 1,
      systemKey: 'loan_disburse',
      isDeleted: 0,
      updatedAt: now
    });
    disburseCat = { id, name: 'Giải ngân khoản vay', type: 'income', icon: 'landmark', color: '#0ea5e9', isSystem: 1, systemKey: 'loan_disburse' };
  } else if (!disburseCat.isSystem || !disburseCat.systemKey || disburseCat.isDeleted) {
    await db.categories.update(disburseCat.id, {
      isSystem: 1,
      systemKey: 'loan_disburse',
      isDeleted: 0,
      updatedAt: Date.now()
    });
    disburseCat.isSystem = 1;
    disburseCat.systemKey = 'loan_disburse';
    disburseCat.isDeleted = 0;
  }

  let repayCat = cats.find(c => c.systemKey === 'loan_repay' || c.name === 'Trả nợ vay ngân hàng');
  if (!repayCat) {
    const now = Date.now();
    const id = await db.categories.add({
      name: 'Trả nợ vay ngân hàng',
      type: 'expense',
      icon: 'badge-percent',
      color: '#ef4444',
      isQuick: 0,
      isSystem: 1,
      systemKey: 'loan_repay',
      isDeleted: 0,
      updatedAt: now
    });
    repayCat = { id, name: 'Trả nợ vay ngân hàng', type: 'expense', icon: 'badge-percent', color: '#ef4444', isSystem: 1, systemKey: 'loan_repay' };
  } else if (!repayCat.isSystem || !repayCat.systemKey || repayCat.isDeleted) {
    await db.categories.update(repayCat.id, {
      isSystem: 1,
      systemKey: 'loan_repay',
      isDeleted: 0,
      updatedAt: Date.now()
    });
    repayCat.isSystem = 1;
    repayCat.systemKey = 'loan_repay';
    repayCat.isDeleted = 0;
  }

  return { disburseCat, repayCat };
}

// Category Operations (CRUD)
async function addCategory(data) {
  const now = Date.now();
  const id = await db.categories.add({
    name: data.name.trim(),
    type: data.type || 'expense',
    icon: data.icon || 'tag',
    color: data.color || '#6366f1',
    isQuick: data.isQuick ? 1 : 0,
    isDeleted: 0,
    updatedAt: now
  });
  if (window.UITransactions && typeof window.UITransactions.invalidateCategoriesCache === 'function') {
    window.UITransactions.invalidateCategoriesCache();
  }
  triggerAutoSync();
  return id;
}

async function updateCategory(id, data) {
  const cat = await db.categories.get(Number(id));
  if (cat && (cat.isSystem || cat.systemKey)) {
    // Cho phép đổi trạng thái chọn nhanh isQuick, nhưng khóa không cho sửa tên, loại
    if (data.name && data.name !== cat.name) {
      throw new Error('Danh mục hệ thống được bảo vệ, không thể sửa đổi tên!');
    }
    if (data.type && data.type !== cat.type) {
      throw new Error('Danh mục hệ thống được bảo vệ, không thể sửa đổi loại!');
    }
  }
  const now = Date.now();
  await db.categories.update(Number(id), {
    ...data,
    updatedAt: now
  });
  if (window.UITransactions && typeof window.UITransactions.invalidateCategoriesCache === 'function') {
    window.UITransactions.invalidateCategoriesCache();
  }
  triggerAutoSync();
}

async function deleteCategory(id) {
  const cat = await db.categories.get(Number(id));
  if (cat && (cat.isSystem || cat.systemKey)) {
    throw new Error('Danh mục hệ thống được bảo vệ, không thể xóa!');
  }
  const now = Date.now();
  await db.categories.update(Number(id), {
    isDeleted: 1,
    updatedAt: now
  });
  if (window.UITransactions && typeof window.UITransactions.invalidateCategoriesCache === 'function') {
    window.UITransactions.invalidateCategoriesCache();
  }
  triggerAutoSync();
}

// Debt Operations (Vay & Cho Vay)
async function addDebt(data) {
  const now = Date.now();
  const debt = {
    ...data,
    id: data.id || generateUniqueId(),
    originalAmount: Number(data.originalAmount),
    remainingAmount: Number(data.originalAmount),
    accountId: Number(data.accountId),
    status: 'active', // 'active' | 'settled' | 'overdue'
    records: [], // list of payments
    isDeleted: 0,
    updatedAt: now
  };

  await db.transaction('rw', db.debts, db.accounts, async () => {
    await db.debts.add(debt);

    // If "lend" (cho mượn): money exits chosen wallet
    // If "borrow" (mượn nợ): money enters chosen wallet
    const acc = await db.accounts.get(debt.accountId);
    if (acc) {
      const newBal = debt.type === 'lend' 
        ? acc.balance - debt.originalAmount 
        : acc.balance + debt.originalAmount;
      await db.accounts.update(acc.id, { balance: newBal, updatedAt: now });
    }
  });

  triggerAutoSync();
}

async function recordDebtPayment(debtId, paymentAmount, accountId, note = '') {
  const now = Date.now();
  const pAmount = Number(paymentAmount);
  const accId = Number(accountId);

  await db.transaction('rw', db.debts, db.accounts, async () => {
    const debt = await db.debts.get(Number(debtId));
    if (!debt || debt.isDeleted) return;

    const newRemaining = Math.max(0, debt.remainingAmount - pAmount);
    const newStatus = newRemaining === 0 ? 'settled' : debt.status;

    const paymentRecord = {
      amount: pAmount,
      date: getLocalDateStr(),
      accountId: accId,
      note: note,
      createdAt: now
    };

    const updatedRecords = [...(debt.records || []), paymentRecord];

    await db.debts.update(debt.id, {
      remainingAmount: newRemaining,
      status: newStatus,
      records: updatedRecords,
      updatedAt: now
    });

    // Update account balance:
    // If debt.type === 'lend' (thu hồi nợ cho vay) -> money enters wallet
    // If debt.type === 'borrow' (trả nợ đi vay) -> money exits wallet
    const acc = await db.accounts.get(accId);
    if (acc) {
      const newBal = debt.type === 'lend' 
        ? acc.balance + pAmount 
        : acc.balance - pAmount;
      await db.accounts.update(acc.id, { balance: newBal, updatedAt: now });
    }
  });

  triggerAutoSync();
}

async function deleteDebt(debtId) {
  const now = Date.now();
  await db.debts.update(Number(debtId), { isDeleted: 1, updatedAt: now });
  triggerAutoSync();
}

/* ==================== QUẢN LÝ SỔ TIẾT KIỆM (SAVINGS OPERATIONS) ==================== */
async function addSaving(data) {
  const now = Date.now();
  const amount = Number(data.balance || data.initialBalance || 0);
  const sourceAccountId = data.sourceAccountId ? Number(data.sourceAccountId) : null;

  const saving = {
    id: data.id || generateUniqueId(),
    name: data.name.trim(),
    bankCode: data.bankCode || '',
    initialBalance: amount,
    balance: amount,
    currency: data.currency || 'VND',
    depositDate: data.depositDate || getLocalDateStr(),
    termMonths: Number(data.termMonths || 0), // 0: không kỳ hạn
    dueDate: data.dueDate || '',
    interestRate: Number(data.interestRate || 0), // %/năm
    nonTermRate: Number(data.nonTermRate || 0.05), // %/năm
    interestDaysYear: Number(data.interestDaysYear || 365),
    interestPayment: data.interestPayment || 'end', // 'end' | 'start' | 'monthly'
    maturityAction: data.maturityAction || 'rollover_all', // 'rollover_all' | 'rollover_principal' | 'settle'
    sourceAccountId: sourceAccountId,
    settleAccountId: data.settleAccountId ? Number(data.settleAccountId) : null,
    status: 'active', // 'active' | 'settled'
    settledDate: null,
    settledAmount: 0,
    description: (data.description || '').trim(),
    excludeFromReport: data.excludeFromReport ? 1 : 0,
    isDeleted: 0,
    updatedAt: now
  };

  await db.transaction('rw', db.savings, db.accounts, async () => {
    const id = await db.savings.add(saving);
    // Nếu có chọn tài khoản trích tiền, tự động trừ tiền trong tài khoản đó
    if (sourceAccountId && amount > 0) {
      const srcAcc = await db.accounts.get(sourceAccountId);
      if (srcAcc) {
        await db.accounts.update(sourceAccountId, {
          balance: srcAcc.balance - amount,
          updatedAt: now
        });
      }
    }
  });

  triggerAutoSync();
}

async function updateSaving(id, data) {
  const now = Date.now();
  await db.savings.update(Number(id), {
    ...data,
    updatedAt: now
  });
  triggerAutoSync();
}

async function settleSaving(id, settleData) {
  const now = Date.now();
  const savingId = Number(id);
  const settleAmount = Number(settleData.settledAmount || 0);
  const targetAccountId = settleData.targetAccountId ? Number(settleData.targetAccountId) : null;

  await db.transaction('rw', db.savings, db.accounts, async () => {
    const saving = await db.savings.get(savingId);
    if (!saving || saving.isDeleted) return;

    await db.savings.update(savingId, {
      status: 'settled',
      settledDate: settleData.settledDate || getLocalDateStr(),
      settledAmount: settleAmount,
      updatedAt: now
    });

    // Nếu người dùng chọn tài khoản nhận tiền tất toán, cộng tiền vào tài khoản
    if (targetAccountId && settleAmount > 0) {
      const targetAcc = await db.accounts.get(targetAccountId);
      if (targetAcc) {
        await db.accounts.update(targetAccountId, {
          balance: targetAcc.balance + settleAmount,
          updatedAt: now
        });
      }
    }
  });

  triggerAutoSync();
}

async function deleteSaving(id) {
  const now = Date.now();
  await db.savings.update(Number(id), { isDeleted: 1, updatedAt: now });
  triggerAutoSync();
}

/* ==================== QUẢN LÝ SỔ TÍCH LŨY (ACCUMULATIONS OPERATIONS) ==================== */
async function addAccumulation(data) {
  const now = Date.now();
  const targetAmount = Number(data.targetAmount || 0);
  const currentAmount = Number(data.currentAmount || 0);
  const sourceAccountId = data.sourceAccountId ? Number(data.sourceAccountId) : null;

  const accumulation = {
    id: data.id || generateUniqueId(),
    name: data.name.trim(),
    targetAmount: targetAmount,
    currentAmount: currentAmount,
    currency: data.currency || 'VND',
    startDate: data.startDate || getLocalDateStr(),
    targetDate: data.targetDate || '',
    durationMonths: Number(data.durationMonths || 0),
    hasRecurring: data.hasRecurring ? 1 : 0,
    recurringAmount: Number(data.recurringAmount || 0),
    recurringFrequency: data.recurringFrequency || 'monthly',
    sourceAccountId: sourceAccountId,
    excludeFromReport: data.excludeFromReport ? 1 : 0,
    status: currentAmount >= targetAmount && targetAmount > 0 ? 'completed' : 'active',
    isDeleted: 0,
    updatedAt: now
  };

  // Chống nhân đôi nếu submit liên tiếp trong vòng 2.5 giây
  const recentAccDup = await db.accumulations
    .filter(a => !a.isDeleted && a.name === accumulation.name && a.targetAmount === accumulation.targetAmount && Math.abs((a.updatedAt || 0) - now) < 2500)
    .first();
  if (recentAccDup) {
    console.warn('Blocked duplicate accumulation submission:', accumulation.name);
    return recentAccDup.id;
  }

  await db.transaction('rw', db.accumulations, db.accounts, async () => {
    await db.accumulations.add(accumulation);
    // Trích tiền khởi điểm từ tài khoản nếu có chọn
    if (sourceAccountId && currentAmount > 0) {
      const srcAcc = await db.accounts.get(sourceAccountId);
      if (srcAcc) {
        await db.accounts.update(sourceAccountId, {
          balance: srcAcc.balance - currentAmount,
          updatedAt: now
        });
      }
    }
  });

  triggerAutoSync();
}

async function updateAccumulation(id, data) {
  const now = Date.now();
  await db.accumulations.update(Number(id), {
    ...data,
    updatedAt: now
  });
  triggerAutoSync();
}

async function depositAccumulation(id, depositAmount, sourceAccountId) {
  const now = Date.now();
  const accId = Number(id);
  const amount = Number(depositAmount);
  const srcId = sourceAccountId ? Number(sourceAccountId) : null;

  await db.transaction('rw', db.accumulations, db.accounts, async () => {
    const item = await db.accumulations.get(accId);
    if (!item || item.isDeleted) return;

    const newAmount = item.currentAmount + amount;
    const isCompleted = item.targetAmount > 0 && newAmount >= item.targetAmount;

    await db.accumulations.update(accId, {
      currentAmount: newAmount,
      status: isCompleted ? 'completed' : 'active',
      updatedAt: now
    });

    if (srcId && amount > 0) {
      const srcAcc = await db.accounts.get(srcId);
      if (srcAcc) {
        await db.accounts.update(srcId, {
          balance: srcAcc.balance - amount,
          updatedAt: now
        });
      }
    }
  });

  triggerAutoSync();
}

async function deleteAccumulation(id) {
  const now = Date.now();
  await db.accumulations.update(Number(id), { isDeleted: 1, updatedAt: now });
  triggerAutoSync();
}

/* ==================== QUẢN LÝ TÀI SẢN (ASSETS OPERATIONS) ==================== */
async function addAsset(data) {
  const now = Date.now();
  const quantity = Number(data.quantity || 1);
  const buyPrice = data.isGift ? 0 : Number(data.buyPrice || 0);
  const currentPrice = Number(data.currentPrice || buyPrice || 0);
  const extraCosts = Number(data.extraCosts || 0);
  const totalBuyValue = Math.round(data.isGift ? extraCosts : (quantity * buyPrice + extraCosts));
  const totalCurrentValue = Math.round(quantity * currentPrice);
  const sourceAccountId = data.sourceAccountId ? Number(data.sourceAccountId) : null;

  const asset = {
    id: data.id || generateUniqueId(),
    assetType: data.assetType || 'other', // 'real_estate' | 'precious_metal' | 'foreign_currency' | 'other'
    subType: data.subType || '',
    name: data.name.trim(),
    isGift: data.isGift ? 1 : 0,
    buyDate: data.buyDate || getLocalDateStr(),
    quantity: quantity,
    unit: data.unit || 'Chiếc',
    currency: data.currency || 'VND',
    buyPrice: buyPrice,
    currentPrice: currentPrice,
    totalBuyValue: totalBuyValue,
    totalCurrentValue: totalCurrentValue,
    exchangeRateBuy: Number(data.exchangeRateBuy || 1),
    exchangeRateCurrent: Number(data.exchangeRateCurrent || 1),
    extraCosts: extraCosts,
    sourceAccountId: sourceAccountId,
    location: (data.location || '').trim(),
    note: (data.note || '').trim(),
    includeInNetWorth: data.includeInNetWorth !== undefined ? (data.includeInNetWorth ? 1 : 0) : 1,
    status: 'holding', // 'holding' | 'liquidated'
    liquidatedDate: null,
    liquidatedPrice: 0,
    isDeleted: 0,
    updatedAt: now
  };

  // Chống nhân đôi nếu submit liên tiếp trong vòng 2.5 giây
  const recentAssetDup = await db.assets
    .filter(x => !x.isDeleted && x.name === asset.name && x.type === asset.type && Math.abs((x.updatedAt || 0) - now) < 2500)
    .first();
  if (recentAssetDup) {
    console.warn('Blocked duplicate asset submission:', asset.name);
    return recentAssetDup.id;
  }

  await db.transaction('rw', db.assets, db.accounts, async () => {
    await db.assets.add(asset);
    // Nếu có chọn tài khoản thanh toán, trừ tiền mua
    if (sourceAccountId && totalBuyValue > 0) {
      const srcAcc = await db.accounts.get(sourceAccountId);
      if (srcAcc) {
        await db.accounts.update(sourceAccountId, {
          balance: srcAcc.balance - totalBuyValue,
          updatedAt: now
        });
      }
    }
  });

  triggerAutoSync();
}

async function updateAsset(id, data) {
  const now = Date.now();
  let existing = await db.assets.get(Number(id));
  if (!existing && db.assets) {
    existing = await db.assets.get(String(id));
  }
  if (!existing) return;

  const targetId = existing.id;
  const isGift = data.isGift !== undefined ? (data.isGift ? 1 : 0) : (existing.isGift ? 1 : 0);
  const quantity = Number(data.quantity !== undefined ? data.quantity : (existing.quantity !== undefined ? existing.quantity : 1));
  const buyPrice = isGift ? 0 : Number(data.buyPrice !== undefined ? data.buyPrice : (existing.buyPrice !== undefined ? existing.buyPrice : 0));
  const currentPrice = Number(data.currentPrice !== undefined ? data.currentPrice : (existing.currentPrice !== undefined ? existing.currentPrice : 0));
  const extraCosts = Number(data.extraCosts !== undefined ? data.extraCosts : (existing.extraCosts !== undefined ? existing.extraCosts : 0));
  const totalBuyValue = Math.round(isGift ? extraCosts : (quantity * buyPrice + extraCosts));
  const totalCurrentValue = Math.round(quantity * currentPrice);

  await db.assets.update(targetId, {
    ...data,
    isGift,
    quantity,
    buyPrice,
    currentPrice,
    extraCosts,
    totalBuyValue,
    totalCurrentValue,
    updatedAt: now
  });
  triggerAutoSync();
}

async function liquidateAsset(id, liquidateData) {
  const now = Date.now();
  const assetId = Number(id);
  const salePrice = Number(liquidateData.salePrice || 0);
  const targetAccountId = liquidateData.targetAccountId ? Number(liquidateData.targetAccountId) : null;

  await db.transaction('rw', db.assets, db.accounts, async () => {
    const item = await db.assets.get(assetId);
    if (!item || item.isDeleted) return;

    await db.assets.update(assetId, {
      status: 'liquidated',
      liquidatedDate: liquidateData.liquidatedDate || getLocalDateStr(),
      liquidatedPrice: salePrice,
      updatedAt: now
    });

    if (targetAccountId && salePrice > 0) {
      const acc = await db.accounts.get(targetAccountId);
      if (acc) {
        await db.accounts.update(targetAccountId, {
          balance: acc.balance + salePrice,
          updatedAt: now
        });
      }
    }
  });

  triggerAutoSync();
}

async function deleteAsset(id) {
  const now = Date.now();
  await db.assets.update(Number(id), { isDeleted: 1, updatedAt: now });
  triggerAutoSync();
}

// ==================== LOANS (SỔ VAY NGÂN HÀNG) CRUD ====================
async function addLoan(loanData) {
  const now = new Date().toISOString();
  const nowTs = Date.now();
  const loan = {
    ...loanData,
    id: loanData.id || generateUniqueId(),
    remainingAmount: loanData.loanAmount,
    status: 'active',
    isDeleted: 0,
    createdAt: now,
    updatedAt: now
  };

  let id;
  const disburseAccId = loan.disbursementAccountId ? Number(loan.disbursementAccountId) : null;
  if (disburseAccId && loan.loanAmount > 0) {
    const { disburseCat } = await getLoanSystemCategories();
    await db.transaction('rw', db.loans, db.accounts, db.transactions, db.categories, async () => {
      id = await db.loans.add(loan);
      const acc = await db.accounts.get(disburseAccId);
      if (acc) {
        await db.accounts.update(acc.id, {
          balance: (acc.balance || 0) + loan.loanAmount,
          updatedAt: nowTs
        });
        // Thêm ghi chú giao dịch thu nhập giải ngân vào ví
        await db.transactions.add({
          type: 'income',
          categoryId: disburseCat ? disburseCat.id : null,
          amount: loan.loanAmount,
          fee: 0,
          accountId: acc.id,
          toAccountId: null,
          date: loan.startDate || now.split('T')[0],
          time: new Date().toTimeString().slice(0, 5),
          note: `Giải ngân sổ vay: ${loan.name}`,
          excludeFromReport: loan.excludeFromReport ? 1 : 0,
          images: [],
          loanId: id,
          loanAction: 'disburse',
          isDeleted: 0,
          createdAt: nowTs,
          updatedAt: nowTs
        });
      }
    });
  } else {
    id = await db.loans.add(loan);
  }
  triggerAutoSync();
  return id;
}

async function updateLoan(id, loanData) {
  const lId = Number(id);
  const now = new Date().toISOString();
  const nowTs = Date.now();

  const { disburseCat } = await getLoanSystemCategories();

  await db.transaction('rw', db.loans, db.accounts, db.transactions, db.categories, async () => {
    const oldLoan = await db.loans.get(lId);
    if (!oldLoan || oldLoan.isDeleted) return;

    let remaining = oldLoan.remainingAmount !== undefined ? oldLoan.remainingAmount : (oldLoan.loanAmount || 0);

    // Nếu người dùng thay đổi số tiền vay ban đầu (ví dụ sửa lúc nhập nhầm):
    if (loanData.loanAmount !== undefined && loanData.loanAmount !== oldLoan.loanAmount) {
      const history = oldLoan.repaymentHistory || [];
      const totalPaid = history.reduce((sum, h) => sum + (h.amount || 0), 0);
      remaining = Math.max(0, loanData.loanAmount - totalPaid);
    }

    // Xử lý đồng bộ ghi chú giao dịch giải ngân vào ví
    const oldDisburseTx = await db.transactions
      .filter(t => t.loanId === lId && t.loanAction === 'disburse' && !t.isDeleted)
      .first();

    const newDisburseAccId = loanData.disbursementAccountId ? Number(loanData.disbursementAccountId) : null;
    const newLoanAmount = loanData.loanAmount !== undefined ? Number(loanData.loanAmount) : (oldLoan.loanAmount || 0);
    const newStartDate = loanData.startDate || oldLoan.startDate || now.split('T')[0];
    const newName = loanData.name || oldLoan.name;
    const newExclude = loanData.excludeFromReport !== undefined ? (loanData.excludeFromReport ? 1 : 0) : (oldLoan.excludeFromReport ? 1 : 0);

    if (oldDisburseTx) {
      const oldAccId = oldDisburseTx.accountId;
      const oldAmount = oldDisburseTx.amount || 0;

      if (!newDisburseAccId) {
        // Đổi sang không cộng vào ví: hoàn tác số dư ví cũ và xóa giao dịch giải ngân
        const oldAcc = await db.accounts.get(oldAccId);
        if (oldAcc) {
          await db.accounts.update(oldAccId, {
            balance: (oldAcc.balance || 0) - oldAmount,
            updatedAt: nowTs
          });
        }
        await db.transactions.update(oldDisburseTx.id, {
          isDeleted: 1,
          updatedAt: nowTs
        });
      } else if (oldAccId === newDisburseAccId) {
        // Vẫn cùng ví: điều chỉnh số dư chênh lệch (nếu đổi loanAmount) và cập nhật thông tin giao dịch
        const diff = newLoanAmount - oldAmount;
        if (diff !== 0) {
          const acc = await db.accounts.get(newDisburseAccId);
          if (acc) {
            await db.accounts.update(newDisburseAccId, {
              balance: (acc.balance || 0) + diff,
              updatedAt: nowTs
            });
          }
        }
        await db.transactions.update(oldDisburseTx.id, {
          categoryId: disburseCat ? disburseCat.id : (oldDisburseTx.categoryId || null),
          amount: newLoanAmount,
          date: newStartDate,
          note: `Giải ngân sổ vay: ${newName}`,
          excludeFromReport: newExclude,
          updatedAt: nowTs
        });
      } else {
        // Đổi sang ví khác: trừ ví cũ, cộng ví mới, cập nhật transaction
        const oldAcc = await db.accounts.get(oldAccId);
        if (oldAcc) {
          await db.accounts.update(oldAccId, {
            balance: (oldAcc.balance || 0) - oldAmount,
            updatedAt: nowTs
          });
        }
        const newAcc = await db.accounts.get(newDisburseAccId);
        if (newAcc) {
          await db.accounts.update(newDisburseAccId, {
            balance: (newAcc.balance || 0) + newLoanAmount,
            updatedAt: nowTs
          });
        }
        await db.transactions.update(oldDisburseTx.id, {
          categoryId: disburseCat ? disburseCat.id : (oldDisburseTx.categoryId || null),
          accountId: newDisburseAccId,
          amount: newLoanAmount,
          date: newStartDate,
          note: `Giải ngân sổ vay: ${newName}`,
          excludeFromReport: newExclude,
          updatedAt: nowTs
        });
      }
    } else {
      // Chưa từng có giao dịch giải ngân vào ví (lúc tạo để ngoài ví, giờ chọn ví nhận)
      if (newDisburseAccId && newLoanAmount > 0) {
        const acc = await db.accounts.get(newDisburseAccId);
        if (acc) {
          await db.accounts.update(acc.id, {
            balance: (acc.balance || 0) + newLoanAmount,
            updatedAt: nowTs
          });
          await db.transactions.add({
            type: 'income',
            categoryId: disburseCat ? disburseCat.id : null,
            amount: newLoanAmount,
            fee: 0,
            accountId: acc.id,
            toAccountId: null,
            date: newStartDate,
            time: new Date().toTimeString().slice(0, 5),
            note: `Giải ngân sổ vay: ${newName}`,
            excludeFromReport: newExclude,
            images: [],
            loanId: lId,
            loanAction: 'disburse',
            isDeleted: 0,
            createdAt: nowTs,
            updatedAt: nowTs
          });
        }
      }
    }

    await db.loans.update(lId, {
      ...loanData,
      remainingAmount: remaining,
      status: remaining <= 0 ? 'settled' : 'active',
      updatedAt: now
    });
  });

  triggerAutoSync();
}

async function payLoan(loanId, paymentAmount, sourceAccountId = null, dateStr = null) {
  const lId = Number(loanId);
  const now = new Date().toISOString();
  const nowTs = Date.now();
  const pDate = dateStr || now.split('T')[0];

  const { repayCat } = await getLoanSystemCategories();

  await db.transaction('rw', db.loans, db.accounts, db.transactions, db.categories, async () => {
    const loan = await db.loans.get(lId);
    if (!loan || loan.isDeleted) return;

    const newRemaining = Math.max(0, (loan.remainingAmount || loan.loanAmount || 0) - paymentAmount);
    const isFullyPaid = newRemaining <= 0;

    const history = loan.repaymentHistory || [];
    history.push({
      date: pDate,
      amount: paymentAmount,
      sourceAccountId: sourceAccountId ? Number(sourceAccountId) : null,
      note: `Trả nợ gốc sổ vay: ${loan.name}`,
      createdAt: now
    });

    await db.loans.update(lId, {
      remainingAmount: newRemaining,
      status: isFullyPaid ? 'settled' : 'active',
      settledDate: isFullyPaid ? pDate : null,
      repaymentHistory: history,
      updatedAt: now
    });

    if (sourceAccountId) {
      const src = await db.accounts.get(Number(sourceAccountId));
      if (src) {
        await db.accounts.update(src.id, {
          balance: (src.balance || 0) - paymentAmount,
          updatedAt: nowTs
        });
        // Ghi nhận giao dịch chi phí trả nợ gốc vào ví
        await db.transactions.add({
          type: 'expense',
          categoryId: repayCat ? repayCat.id : null,
          amount: paymentAmount,
          fee: 0,
          accountId: src.id,
          toAccountId: null,
          date: pDate,
          time: new Date().toTimeString().slice(0, 5),
          note: `Trả nợ gốc sổ vay: ${loan.name}`,
          excludeFromReport: loan.excludeFromReport ? 1 : 0,
          images: [],
          loanId: lId,
          loanAction: 'repay',
          isDeleted: 0,
          createdAt: nowTs,
          updatedAt: nowTs
        });
      }
    }
  });

  triggerAutoSync();
}

async function deleteLoan(id) {
  const lId = Number(id);
  const now = new Date().toISOString();
  const nowTs = Date.now();

  await db.transaction('rw', db.loans, db.accounts, db.transactions, async () => {
    const loan = await db.loans.get(lId);
    if (!loan || loan.isDeleted) return;

    // Tìm các giao dịch liên quan đến sổ vay và hoàn tác số dư ví
    const relatedTxs = await db.transactions
      .filter(t => t.loanId === lId && !t.isDeleted)
      .toArray();

    for (const tx of relatedTxs) {
      const acc = await db.accounts.get(tx.accountId);
      if (acc) {
        if (tx.type === 'income') {
          await db.accounts.update(acc.id, {
            balance: (acc.balance || 0) - tx.amount,
            updatedAt: nowTs
          });
        } else if (tx.type === 'expense') {
          await db.accounts.update(acc.id, {
            balance: (acc.balance || 0) + tx.amount,
            updatedAt: nowTs
          });
        }
      }
      await db.transactions.update(tx.id, {
        isDeleted: 1,
        updatedAt: nowTs
      });
    }

    await db.loans.update(lId, { isDeleted: 1, updatedAt: now });
  });

  triggerAutoSync();
}

// Calculation Utilities
async function getNetWorth() {
  const accounts = await db.accounts.where('isDeleted').equals(0).toArray();
  const totalAccountBalance = accounts
    .filter(a => !a.isArchived && (!a._isSharedItem || a.includeInReport))
    .reduce((sum, a) => sum + (a.balance || 0), 0);

  // Sổ tiết kiệm đang gửi
  let totalSavings = 0;
  try {
    if (db.savings) {
      const savingsList = await db.savings.where('isDeleted').equals(0).toArray();
      totalSavings = savingsList
        .filter(s => s.status !== 'settled' && (!s._isSharedItem || s.includeInReport))
        .reduce((sum, s) => sum + (s.balance || 0), 0);
    }
  } catch (e) {
    console.warn('Savings read error:', e);
  }

  // Sổ tích lũy
  let totalAccumulations = 0;
  try {
    if (db.accumulations) {
      const accList = await db.accumulations.where('isDeleted').equals(0).toArray();
      totalAccumulations = accList
        .filter(a => (!a._isSharedItem || a.includeInReport))
        .reduce((sum, a) => sum + (a.currentAmount || 0), 0);
    }
  } catch (e) {
    console.warn('Accumulations read error:', e);
  }

  // Tài sản (Bất động sản, Kim loại quý, Ngoại tệ, Tài sản khác)
  let totalAssets = 0;
  try {
    if (db.assets) {
      const assetList = await db.assets.where('isDeleted').equals(0).toArray();
      totalAssets = assetList
        .filter(a => a.status !== 'liquidated' && a.includeInNetWorth !== 0 && (!a._isSharedItem || a.includeInReport))
        .reduce((sum, a) => {
          const qty = a.quantity !== undefined && !isNaN(Number(a.quantity)) ? Number(a.quantity) : 1;
          const curP = a.currentPrice !== undefined && !isNaN(Number(a.currentPrice)) ? Number(a.currentPrice) : (a.buyPrice || 0);
          const val = Math.round(qty * curP);
          // Tự động sửa lại totalCurrentValue nếu từng bị lưu sai do bug trước đó
          if (a.id && a.totalCurrentValue !== val) {
            db.assets.update(a.id, { totalCurrentValue: val, updatedAt: Date.now() }).catch(() => {});
          }
          return sum + val;
        }, 0);
    }
  } catch (e) {
    console.warn('Assets read error:', e);
  }

  // Sổ vay ngân hàng (Nghĩa vụ nợ gốc còn lại)
  let totalLoans = 0;
  try {
    if (db.loans) {
      const loanList = await db.loans.where('isDeleted').equals(0).toArray();
      totalLoans = loanList
        .filter(l => l.status !== 'settled' && (!l._isSharedItem || l.includeInReport))
        .reduce((sum, l) => sum + (l.remainingAmount !== undefined ? l.remainingAmount : (l.loanAmount || 0)), 0);
    }
  } catch (e) {
    console.warn('Loans read error:', e);
  }

  const activeDebts = await db.debts.where('isDeleted').equals(0).toArray();
  // lend = nợ cần thu (tài sản tăng)
  // borrow = nợ cần trả (nghĩa vụ tài chính)
  const totalLend = activeDebts.filter(d => d.type === 'lend' && d.status !== 'settled').reduce((s, d) => s + d.remainingAmount, 0);
  const totalBorrow = activeDebts.filter(d => d.type === 'borrow' && d.status !== 'settled').reduce((s, d) => s + d.remainingAmount, 0) + totalLoans;

  // Tổng có: Tổng các tài khoản/tài sản như cũ (ví, tiết kiệm, tích lũy, tài sản đầu tư)
  const grandTotalAssets = totalAccountBalance + totalSavings + totalAccumulations + totalAssets;

  // Tài chính hiện có (Tài sản ròng) = Tổng có + Cho vay - Sổ nợ
  const netWorth = grandTotalAssets + totalLend - totalBorrow;

  return {
    totalAccountBalance,
    totalSavings,
    totalAccumulations,
    totalAssets,
    totalLoans,
    grandTotalAssets,
    totalCo: grandTotalAssets,
    totalNo: totalBorrow,
    totalLend,
    totalBorrow,
    netWorth
  };
}

// Auto-sync debouncer hook
let autoSyncTimeout = null;
function triggerAutoSync() {
  try {
    if (window.SyncCoordinator) {
      if (typeof window.SyncCoordinator.notifyDataChanged === 'function') {
        window.SyncCoordinator.notifyDataChanged();
      } else if (typeof window.SyncCoordinator.notifyDataChange === 'function') {
        window.SyncCoordinator.notifyDataChange();
      }
    } else {
      if (autoSyncTimeout) clearTimeout(autoSyncTimeout);
      autoSyncTimeout = setTimeout(() => {
        try {
          if (window.googleDriveService && window.googleDriveService.isAutoSyncEnabled()) {
            window.googleDriveService.sync();
          }
        } catch (e) {
          console.warn('[AutoSync] Error:', e);
        }
      }, 3000);
    }
  } catch (err) {
    console.warn('[AutoSync] triggerAutoSync error:', err);
  }
}
window.triggerAutoSync = triggerAutoSync;

// Kiểm tra tài khoản có áp dụng ngân sách không:
// - Nếu đã cài đặt rõ (1 hoặc 0 / true hoặc false): tuân theo cài đặt đó
// - Với tài khoản được chia sẻ từ người khác (_isSharedItem): mặc định TẮT (false)
// - Với tài khoản cá nhân: mặc định BẬT (trừ khi đánh dấu excludeFromReport)
function isAccountBudgetEnabled(acc) {
  if (!acc) return false;
  if (acc.includeInBudget !== undefined && acc.includeInBudget !== null) {
    return acc.includeInBudget === 1 || acc.includeInBudget === true;
  }
  if (acc._isSharedItem) {
    return false;
  }
  return !acc.excludeFromReport;
}
window.isAccountBudgetEnabled = isAccountBudgetEnabled;

// Duy trì và củng cố thứ tự hiển thị tùy chỉnh của tài khoản trên thiết bị (không bị đồng bộ làm xáo trộn)
async function enforceAccountsDisplayOrder() {
  try {
    const orderSetting = await db.settings.get('accountsDisplayOrder');
    const orderList = orderSetting && Array.isArray(orderSetting.value) ? orderSetting.value.map(Number) : [];

    const allAccounts = await db.accounts.where('isDeleted').equals(0).toArray();
    if (!allAccounts || allAccounts.length === 0) return;

    allAccounts.sort((a, b) => {
      const idA = Number(a.id);
      const idB = Number(b.id);
      const idxA = orderList.indexOf(idA);
      const idxB = orderList.indexOf(idB);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      const oA = a.order !== undefined && a.order !== null ? a.order : 999;
      const oB = b.order !== undefined && b.order !== null ? b.order : 999;
      if (oA !== oB) return oA - oB;
      return idA - idB;
    });

    const now = Date.now();
    for (let i = 0; i < allAccounts.length; i++) {
      if (allAccounts[i].order !== i) {
        await db.accounts.update(allAccounts[i].id, { order: i, updatedAt: now });
      }
    }
  } catch (err) {
    console.warn('[AccountsOrder] Enforce error:', err);
  }
}
window.enforceAccountsDisplayOrder = enforceAccountsDisplayOrder;

// Xoá sạch toàn bộ dữ liệu người dùng trên máy để phục vụ đổi tài khoản hoặc khôi phục trạng thái mới
async function wipeAndResetLocalDatabase(options = {}) {
  await db.transactions.clear();
  await db.debts.clear();
  await db.budgets.clear();
  await db.recurring.clear();
  if (db.savings) await db.savings.clear();
  if (db.accumulations) await db.accumulations.clear();
  if (db.assets) await db.assets.clear();
  if (db.loans) await db.loans.clear();
  if (db.loan_schedules) await db.loan_schedules.clear();
  if (db.trips) await db.trips.clear();
  if (db.splits) await db.splits.clear();

  // Reset tài khoản về mặc định ban đầu với timestamp = 1 (untouched) để không đè lên bản sao lưu từ remote khi đồng bộ
  await db.accounts.clear();
  await db.accounts.bulkAdd(DEFAULT_ACCOUNTS.map((a, index) => ({
    ...a,
    order: a.order ?? index,
    isDeleted: 0,
    updatedAt: 1,
    restoredAt: 0
  })));

  // Nếu là khôi phục cài đặt gốc toàn diện
  if (options && (options.fullReset || options.wipeAllSettings)) {
    await db.settings.clear();
  } else {
    // Xoá các mốc đồng bộ lưu trong settings (BẢO LƯU syncLeftSharedItems để không bị nạp lại các mục chia sẻ đã rời khỏi)
    await db.settings.delete('syncServerLastSyncTime');
    await db.settings.delete('lastSyncTime');
    await db.settings.delete('dropboxLastSyncTime');
    await db.settings.delete('lastSyncSuccessTime');
    await db.settings.delete('lastSyncTargetName');
    await db.settings.delete('syncServerActiveVaultId');
    await db.settings.delete('syncOwnedSharedProjections');
    await db.settings.delete('googleDriveReceivedFiles');
    // KHÔNG xoá syncLeftSharedItems để ngăn các mục đã rời khỏi bị nạp lại
  }

  if (typeof recalculateAccountBalances === 'function') {
    await recalculateAccountBalances();
  }
}
window.wipeAndResetLocalDatabase = wipeAndResetLocalDatabase;

/* ==================== QUẢN LÝ CHUYẾN ĐI & SỰ KIỆN (TRIPS) ==================== */
async function getTrips(includeDeleted = false) {
  if (!db.isOpen()) {
    try { await db.open(); } catch (_) {}
  }
  if (!db.trips) return [];
  try {
    const list = await db.trips.toArray();
    return includeDeleted ? list : list.filter(t => !t.isDeleted);
  } catch (e) {
    console.warn('Error reading trips:', e);
    return [];
  }
}

async function getTripById(id) {
  if (!db.isOpen()) {
    try { await db.open(); } catch (_) {}
  }
  if (!db.trips) return null;
  try {
    return await db.trips.get(Number(id));
  } catch (e) {
    console.warn('Error reading trip:', e);
    return null;
  }
}

async function saveTrip(tripData) {
  if (!db.isOpen()) {
    try { await db.open(); } catch (_) {}
  }
  if (!db.trips) return null;
  const now = Date.now();
  const payload = {
    ...tripData,
    budget: Number(tripData.budget) || 0,
    members: Array.isArray(tripData.members) ? tripData.members : (tripData.members ? String(tripData.members).split(',').map(m => m.trim()).filter(Boolean) : []),
    status: tripData.status || 'active',
    isDeleted: tripData.isDeleted ? 1 : 0,
    updatedAt: now
  };

  if (payload.id) {
    await db.trips.update(Number(payload.id), payload);
    triggerAutoSync();
    return Number(payload.id);
  } else {
    payload.createdAt = now;
    const newId = await db.trips.add(payload);
    triggerAutoSync();
    return newId;
  }
}

async function deleteTrip(id) {
  if (!db.trips) return false;
  try {
    await db.trips.update(Number(id), { isDeleted: 1, updatedAt: Date.now() });
    triggerAutoSync();
    return true;
  } catch (e) {
    console.warn('Error deleting trip:', e);
    return false;
  }
}

async function getTripTransactions(tripId) {
  try {
    const tId = Number(tripId);
    const txs = await db.transactions.where('isDeleted').equals(0).toArray();
    return txs.filter(t => Number(t.tripId) === tId);
  } catch (e) {
    console.warn('Error getTripTransactions:', e);
    return [];
  }
}

/* ==================== QUẢN LÝ CHIA TIỀN NHÓM (SPLITS) ==================== */
async function getSplits(tripId = null) {
  if (!db.isOpen()) {
    try { await db.open(); } catch (_) {}
  }
  if (!db.splits) return [];
  try {
    const all = (await db.splits.toArray()).filter(s => !s.isDeleted);
    if (tripId !== null) {
      return all.filter(s => Number(s.tripId) === Number(tripId));
    }
    return all;
  } catch (e) {
    console.warn('Error reading splits:', e);
    return [];
  }
}

async function saveSplit(splitData) {
  if (!db.isOpen()) {
    try { await db.open(); } catch (_) {}
  }
  if (!db.splits) return null;
  const now = Date.now();
  const payload = {
    ...splitData,
    totalAmount: Number(splitData.totalAmount) || 0,
    tripId: splitData.tripId ? Number(splitData.tripId) : null,
    txId: splitData.txId ? Number(splitData.txId) : null,
    isDeleted: splitData.isDeleted ? 1 : 0,
    updatedAt: now
  };

  if (payload.id) {
    await db.splits.update(Number(payload.id), payload);
    triggerAutoSync();
    return Number(payload.id);
  } else {
    payload.createdAt = now;
    const id = await db.splits.add(payload);
    triggerAutoSync();
    return id;
  }
}

window.getTrips = getTrips;
window.getTripById = getTripById;
window.saveTrip = saveTrip;
window.deleteTrip = deleteTrip;
window.getTripTransactions = getTripTransactions;
window.getSplits = getSplits;
window.saveSplit = saveSplit;

/* ==================== CHUẨN HÓA TRẠNG THÁI CHIA SẺ THEO DỊCH VỤ ĐỒNG BỘ ==================== */
const ShareServiceUtils = {
  _ownedProjectionsCache: null,
  _listenerBound: false,

  _ensureListener() {
    if (this._listenerBound || typeof window === 'undefined') return;
    this._listenerBound = true;
    window.addEventListener('shared-items-updated', () => {
      this._ownedProjectionsCache = null;
    });
  },

  /**
   * Trả về trạng thái đăng nhập (loggedIn) và sẵn sàng hoạt động (active: autoSync !== false)
   * cho cả 3 dịch vụ đồng bộ hiện tại: server, google-drive, dropbox.
   */
  getServiceConnectionStates() {
    const sService = window.serverSyncService;
    const gService = window.googleDriveService;
    const dService = window.dropboxService;

    const serverLoggedIn = Boolean(sService && sService.serverUrl && sService.token);
    const driveLoggedIn = Boolean(
      gService && (
        gService.isConnected ||
        gService.accessToken ||
        (gService.workerUrl && gService.refreshToken) ||
        gService.userProfile
      )
    );
    const dropboxLoggedIn = Boolean(
      dService && (
        dService.accessToken ||
        dService.refreshToken ||
        dService.userProfile
      )
    );

    return {
      server: {
        loggedIn: serverLoggedIn,
        active: serverLoggedIn && sService.autoSync !== false
      },
      'google-drive': {
        loggedIn: driveLoggedIn,
        active: driveLoggedIn && gService.autoSync !== false
      },
      dropbox: {
        loggedIn: dropboxLoggedIn,
        active: dropboxLoggedIn && dService.autoSync !== false
      }
    };
  },

  isServiceLoggedIn(serviceName) {
    const states = this.getServiceConnectionStates();
    const key = serviceName || 'server';
    return Boolean(states[key]?.loggedIn);
  },

  isServiceActive(serviceName) {
    const states = this.getServiceConnectionStates();
    const key = serviceName || 'server';
    return Boolean(states[key]?.active);
  },

  async loadOwnedSharedProjections(forceRefresh = false) {
    this._ensureListener();
    if (!forceRefresh && Array.isArray(this._ownedProjectionsCache)) {
      return this._ownedProjectionsCache;
    }
    try {
      if (typeof db !== 'undefined' && db.settings) {
        const setting = await db.settings.get('syncOwnedSharedProjections');
        this._ownedProjectionsCache = (setting && Array.isArray(setting.value)) ? [...setting.value] : [];
      } else {
        this._ownedProjectionsCache = [];
      }
    } catch (_) {
      this._ownedProjectionsCache = [];
    }
    return this._ownedProjectionsCache;
  },

  getOwnedSharedProjectionsSync() {
    this._ensureListener();
    return Array.isArray(this._ownedProjectionsCache) ? this._ownedProjectionsCache : null;
  },

  setOwnedSharedProjectionsCache(list) {
    this._ensureListener();
    this._ownedProjectionsCache = Array.isArray(list) ? [...list] : [];
  },

  /**
   * Kiểm tra tài khoản/sổ cá nhân có thực sự đang được chia sẻ trên ít nhất 1 dịch vụ đang bật hay không.
   * Nếu chỉ còn cờ isShared cũ từ một dịch vụ đã tắt hoặc đã ngắt kết nối -> trả về false.
   */
  isItemActivelySharedByMe(item, itemType = 'account', ownedProjections = null) {
    if (!item || item._isSharedItem) return false;
    if (!(item.isShared === 1 || item.isShared === true)) return false;

    const states = this.getServiceConnectionStates();
    const projections = Array.isArray(ownedProjections)
      ? ownedProjections
      : this.getOwnedSharedProjectionsSync();

    if (Array.isArray(projections)) {
      const itemProjs = projections.filter(
        x => x && x.itemType === itemType && String(x.itemId) === String(item.id)
      );
      if (itemProjs.length > 0) {
        return itemProjs.some(p => Boolean(states[p.service || 'server']?.active));
      }
      // Đã nạp danh sách projection nhưng mục này không thuộc bất kỳ dịch vụ nào
      return false;
    }

    // Fallback khi cache projection chưa kịp nạp: chỉ hiện nếu có ít nhất 1 dịch vụ đang bật
    return Boolean(states.server.active || states['google-drive'].active || states.dropbox.active);
  },

  /**
   * Render badge icon share mini thống nhất cho cả tab Tài khoản, Ghi chép và các Picker.
   */
  renderMiniShareIndicator(item, options = {}) {
    if (!item) return '';
    const itemType = options.itemType || 'account';
    const isSharedItem = !!item._isSharedItem;
    const isSharedByMe = !isSharedItem && this.isItemActivelySharedByMe(item, itemType, options.ownedProjections || null);

    if (!isSharedItem && !isSharedByMe) return '';

    const size = options.size || 12;
    const svgSize = options.svgSize || Math.max(6.5, Math.round((size * 0.56) * 10) / 10);
    const shareSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${svgSize}" height="${svgSize}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" style="width: ${svgSize}px; height: ${svgSize}px; display: block;"><circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line></svg>`;

    if (options.useCssClassOnly) {
      return isSharedItem
        ? `<div class="mini-share-indicator shared" title="${options.sharedTitle || 'Tài khoản được chia sẻ'}">${shareSvg}</div>`
        : `<div class="mini-share-indicator owner" title="${options.ownerTitle || 'Tài khoản đang chia sẻ'}">${shareSvg}</div>`;
    }

    const extraStyle = options.extraStyle || '';
    const bg = isSharedItem ? '#3b82f6' : '#10b981';
    const cls = isSharedItem ? 'shared' : 'owner';
    const title = isSharedItem ? (options.sharedTitle || 'Được chia sẻ') : (options.ownerTitle || 'Đang chia sẻ');

    return `<div class="mini-share-indicator ${cls}" style="position: absolute; bottom: -2px; right: -2px; width: ${size}px; height: ${size}px; border-radius: 50%; background: ${bg}; color: #fff; display: flex; align-items: center; justify-content: center; border: 1.5px solid var(--bg-card); font-size: ${Math.max(6, Math.round(size * 0.55))}px; ${extraStyle}" title="${title}">${shareSvg}</div>`;
  },

  /**
   * Dọn dẹp projection sở hữu thuộc dịch vụ vừa ngắt kết nối và tắt cờ isShared cho các mục
   * không còn được chia sẻ trên bất kỳ dịch vụ nào khác.
   */
  async cleanupOwnedSharesForService(serviceName) {
    if (typeof db === 'undefined' || !db.settings) return;
    try {
      const ownedSetting = await db.settings.get('syncOwnedSharedProjections');
      let remaining = (ownedSetting && Array.isArray(ownedSetting.value)) ? [...ownedSetting.value] : [];
      const prevLen = remaining.length;

      remaining = remaining.filter(x => {
        if (!x) return false;
        const svc = x.service || 'server';
        return svc !== serviceName;
      });

      if (remaining.length !== prevLen) {
        await db.settings.put({ key: 'syncOwnedSharedProjections', value: remaining });
      }
      this.setOwnedSharedProjectionsCache(remaining);

      const tables = [
        { type: 'account', table: db.accounts },
        { type: 'savings', table: db.savings },
        { type: 'accumulation', table: db.accumulations },
        { type: 'loan', table: db.loans },
        { type: 'asset', table: db.assets }
      ];
      const now = Date.now();
      for (const { type, table } of tables) {
        if (!table) continue;
        const list = (await table.toArray()).filter(item => !item._isSharedItem && (item.isShared === 1 || item.isShared === true));
        for (const item of list) {
          const stillShared = remaining.some(x => x.itemType === type && String(x.itemId) === String(item.id));
          if (!stillShared) {
            await table.update(item.id, { isShared: 0, updatedAt: now });
          }
        }
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('shared-items-updated', { detail: { action: 'cleanup', service: serviceName } }));
      }
    } catch (err) {
      console.warn(`[ShareServiceUtils] Lỗi dọn dẹp chia sẻ cho dịch vụ ${serviceName}:`, err);
    }
  }
};
window.ShareServiceUtils = ShareServiceUtils;

