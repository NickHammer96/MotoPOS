import './config.js';
import { db, DB_FILE } from './db.js';
import { createInvoice, createPurchase } from './services.js';

function dateOffset(days, time = '08:00:00') {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}${time ? ' ' + time : ''}`;
}

// Bộ sinh số ngẫu nhiên cố định để dữ liệu mẫu ổn định giữa các lần chạy
let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = (arr) => arr[Math.floor(rand() * arr.length)];

export function seedDemoData() {
  const run = db.transaction(() => {
    const cats = ['Phanh', 'Truyền động', 'Điện - Đánh lửa', 'Dầu nhớt', 'Lọc', 'Lốp - Săm', 'Đèn - Còi', 'Dịch vụ'];
    const catId = {};
    for (const name of cats) {
      catId[name] = db.prepare('INSERT INTO categories (name) VALUES (?)').run(name).lastInsertRowid;
    }

    // [tên, mã phụ tùng, hãng, dòng xe, nhóm, đvcb, giá bán, giá vốn, tồn tối thiểu, vị trí kệ, dịch vụ?, đơn vị quy đổi]
    const products = [
      ['Má phanh trước (bố thắng đĩa)', '06455-KVB-951', 'Honda', 'Vision, Air Blade, Lead', 'Phanh', 'Bộ', 95000, 62000, 5, 'A1', 0, []],
      ['Má phanh sau (bố thắng đùm)', '06430-KWW-640', 'Honda', 'Wave Alpha, Wave RSX, Future', 'Phanh', 'Bộ', 65000, 40000, 5, 'A1', 0, []],
      ['Dây phanh sau', '43450-KWW-640', 'Honda', 'Wave Alpha, Wave RSX', 'Phanh', 'Sợi', 45000, 28000, 5, 'A2', 0, []],
      ['Bộ nhông xích (nhông sên dĩa)', '06406-KWW-900', 'Honda', 'Wave Alpha, Wave RSX', 'Truyền động', 'Bộ', 320000, 235000, 3, 'B1', 0, []],
      ['Bộ nhông xích Exciter 150', '2ND-F5440-00', 'Yamaha', 'Exciter 150', 'Truyền động', 'Bộ', 450000, 340000, 2, 'B1', 0, []],
      ['Dây curoa Vision', '23100-K44-V01', 'Honda', 'Vision', 'Truyền động', 'Sợi', 280000, 205000, 2, 'B2', 0, []],
      ['Bugi CPR8EA-9', 'CPR8EA-9', 'NGK', 'Wave, Vision, Air Blade, Lead', 'Điện - Đánh lửa', 'Cái', 55000, 36000, 10, 'C1', 0, [['Hộp', 10, 520000]]],
      ['Bình ắc quy GTZ5S', 'GTZ5S', 'GS', 'Wave, Sirius, Future, Vision', 'Điện - Đánh lửa', 'Cái', 380000, 290000, 2, 'C2', 0, []],
      ['Nhớt Honda 0.8L', '08232-2MA-K0LZ', 'Honda', 'Xe số', 'Dầu nhớt', 'Chai', 95000, 72000, 24, 'D1', 0, [['Thùng', 24, 2160000]]],
      ['Nhớt Castrol Power1 Scooter 0.8L', 'POWER1-SC-08', 'Castrol', 'Xe tay ga', 'Dầu nhớt', 'Chai', 120000, 92000, 12, 'D1', 0, [['Thùng', 12, 1380000]]],
      ['Nhớt hộp số (nhớt láp) 120ml', 'GEAR-120', 'Honda', 'Xe tay ga', 'Dầu nhớt', 'Chai', 35000, 22000, 12, 'D2', 0, []],
      ['Lọc gió Vision', '17210-K44-V00', 'Honda', 'Vision', 'Lọc', 'Cái', 85000, 55000, 4, 'E1', 0, []],
      ['Lọc gió Wave Alpha', '17211-KWW-640', 'Honda', 'Wave Alpha, Wave RSX', 'Lọc', 'Cái', 65000, 42000, 4, 'E1', 0, []],
      ['Lốp IRC 80/90-14', 'IRC-80/90-14', 'IRC', 'Vision, Lead (bánh sau)', 'Lốp - Săm', 'Cái', 420000, 330000, 2, 'F1', 0, []],
      ['Săm (ruột) 2.25-17', 'CS-2.25-17', 'Casumina', 'Wave, Sirius, Future', 'Lốp - Săm', 'Cái', 65000, 42000, 6, 'F2', 0, []],
      ['Bóng đèn pha LED H4', 'LED-H4', 'Philips', 'Wave, Sirius, Future, Exciter', 'Đèn - Còi', 'Cái', 150000, 98000, 4, 'G1', 0, []],
      ['Còi xe 12V', 'HORN-12V', 'Denso', 'Mọi dòng xe 12V', 'Đèn - Còi', 'Cái', 85000, 55000, 3, 'G2', 0, []],
      ['Công thay nhớt', null, null, null, 'Dịch vụ', 'Lần', 10000, 0, 0, null, 1, []],
      ['Công thay má phanh', null, null, null, 'Dịch vụ', 'Lần', 30000, 0, 0, null, 1, []],
      ['Công thay nhông xích', null, null, null, 'Dịch vụ', 'Lần', 50000, 0, 0, null, 1, []],
      ['Vá săm', null, null, null, 'Dịch vụ', 'Lần', 20000, 0, 0, null, 1, []],
    ];

    // 2 chi nhánh mẫu, mỗi chi nhánh một danh mục hàng riêng
    const branchNames = ['Phụ tùng xe máy số 1', 'Phụ tùng xe máy số 2'];
    const branchIds = branchNames.map((name, i) => {
      const code = `CN${String(i + 1).padStart(2, '0')}`;
      const ex = db.prepare('SELECT id FROM branches WHERE code = ?').get(code);
      if (ex) {
        db.prepare('UPDATE branches SET name = ?, active = 1 WHERE id = ?').run(name, ex.id);
        return ex.id;
      }
      return db.prepare('INSERT INTO branches (code, name) VALUES (?, ?)').run(code, name).lastInsertRowid;
    });
    const catalog = [
      [0, 1, 2, 3, 5, 6, 7, 8, 10, 11, 12, 14, 16, 17, 18, 19, 20],
      [0, 1, 3, 4, 6, 8, 9, 12, 13, 14, 15, 17, 18, 20],
    ];

    const insP = db.prepare(
      `INSERT INTO products (code, name, part_no, brand, compatible_models, category_id, base_unit, sale_price, cost_price,
         min_stock, location, is_service, branch_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insU = db.prepare('INSERT INTO product_units (product_id, unit_name, factor, sale_price) VALUES (?, ?, ?, ?)');
    let seq = 0;
    const byBranch = branchIds.map((branchId, bi) =>
      catalog[bi].map((idx) => {
        const p = products[idx];
        const code = (p[10] ? 'DV' : 'SP') + String(++seq).padStart(6, '0');
        const id = insP
          .run(code, p[0], p[1], p[2], p[3], catId[p[4]], p[5], p[6], p[7], p[8], p[9], p[10], branchId)
          .lastInsertRowid;
        for (const [u, f, price] of p[11]) insU.run(id, u, f, price);
        return { id, idx, name: p[0], base_unit: p[5], price: p[6], cost: p[7], service: !!p[10], units: p[11] };
      })
    );

    const insS = db.prepare('INSERT INTO suppliers (code, name, phone, address) VALUES (?, ?, ?, ?)');
    const s1 = insS.run('NCC0001', 'Đại lý phụ tùng Minh Phát', '02839501234', 'Q.5, TP.HCM').lastInsertRowid;
    const s2 = insS.run('NCC0002', 'Công ty TNHH Dầu nhớt Phương Nam', '02837261433', 'Q. Tân Bình, TP.HCM').lastInsertRowid;

    const insC = db.prepare('INSERT INTO customers (code, name, phone, address, note) VALUES (?, ?, ?, ?, ?)');
    const customers = [
      ['Nguyễn Văn An', '0901234567', 'Q.3, TP.HCM', 'Wave Alpha 59X1-123.45'],
      ['Trần Thị Bình', '0912345678', 'Q.10, TP.HCM', 'Vision 59C2-678.90'],
      ['Lê Hoàng Cường', '0987654321', 'Thủ Đức, TP.HCM', 'Exciter 150'],
      ['Phạm Thu Dung', '0934567890', 'Bình Thạnh, TP.HCM', 'Lead'],
    ].map((c, i) => insC.run('KH' + String(i + 1).padStart(6, '0'), ...c).lastInsertRowid);

    // Nhập hàng 40 ngày trước cho từng chi nhánh (dịch vụ không nhập kho)
    branchIds.forEach((branchId, bi) => {
      createPurchase({
        branch_id: branchId,
        supplier_id: bi === 1 ? s2 : s1,
        created_at: dateOffset(-40 + bi),
        items: byBranch[bi]
          .filter((p) => !p.service)
          .map((p) => ({
            product_id: p.id,
            unit_name: p.base_unit,
            quantity: p.price >= 300000 ? 6 : p.price >= 100000 ? 20 : 60,
            unit_cost: p.cost,
          })),
      });
    });
    // Đợt nhập thứ hai giá vốn cao hơn (giá vốn tính nhập trước xuất trước); chưa trả tiền -> công nợ nhà cung cấp
    const bugi = byBranch[0].find((p) => p.idx === 6);
    createPurchase({
      branch_id: branchIds[0],
      supplier_id: s1,
      created_at: dateOffset(-20),
      items: [{ product_id: bugi.id, unit_name: 'Hộp', quantity: 3, unit_cost: 380000 }],
      paid: 0,
    });

    // Hóa đơn bán hàng 14 ngày gần nhất, mỗi hóa đơn thuộc 1 chi nhánh
    for (let day = -13; day <= 0; day++) {
      branchIds.forEach((branchId, bi) => {
        const n = 1 + Math.floor(rand() * 4);
        for (let k = 0; k < n; k++) {
          const hour = String(8 + Math.floor(rand() * 12)).padStart(2, '0');
          const minute = String(Math.floor(rand() * 60)).padStart(2, '0');
          const lines = 1 + Math.floor(rand() * 3);
          const used = new Set();
          const items = [];
          for (let l = 0; l < lines; l++) {
            const p = pick(byBranch[bi]);
            if (used.has(p.id)) continue;
            used.add(p.id);
            const unit = p.units.length && p.units[0][1] <= 10 && rand() < 0.3 ? p.units[0] : null;
            items.push({
              product_id: p.id,
              unit_name: unit ? unit[0] : p.base_unit,
              quantity: unit ? 1 : p.service || p.price >= 100000 ? 1 : 1 + Math.floor(rand() * 3),
              unit_price: unit ? unit[2] : p.price,
            });
          }
          try {
            createInvoice({
              branch_id: branchId,
              customer_id: rand() < 0.4 ? pick(customers) : null,
              payment_method: rand() < 0.3 ? 'transfer' : 'cash',
              created_at: dateOffset(day, `${hour}:${minute}:00`),
              items,
            });
          } catch {
            /* bỏ qua nếu hết hàng */
          }
        }
      });
    }
  });
  run();
}

// Chạy trực tiếp: node src/seed.js [--reset]
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  if (process.argv.includes('--reset')) {
    db.exec(`
      DELETE FROM invoice_item_batches; DELETE FROM invoice_items; DELETE FROM invoices;
      DELETE FROM purchase_items; DELETE FROM purchases; DELETE FROM batches;
      DELETE FROM product_units; DELETE FROM products; DELETE FROM categories;
      DELETE FROM customers; DELETE FROM suppliers;
    `);
  }
  seedDemoData();
  console.log('Đã tạo dữ liệu mẫu tại', DB_FILE);
}
