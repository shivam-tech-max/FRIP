import * as XLSX from "xlsx";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const products = [
  ["Amul Gold Milk 1L", "Dairy", 180, 45, 65, 20, "2026-12-15"],
  ["Britannia Bread", "Bakery", 70, 25, 35, 20, "2026-12-10"],
  ["Tata Salt 1kg", "Staples", 240, 16, 24, 30, ""],
  ["Basmati Rice 5kg", "Staples", 120, 350, 480, 25, ""],
  ["Maggi 2-Minute Noodles", "Snacks", 320, 35, 48, 40, "2027-06-10"],
  ["Coca-Cola 750ml", "Beverages", 260, 30, 45, 35, "2027-05-15"],
  ["Parle-G 800g", "Biscuits", 220, 55, 75, 30, "2027-04-20"],
  ["Kissan Tomato Ketchup 1kg", "Condiments", 15, 140, 190, 20, "2026-12-01"],
  ["Lays Classic 52g", "Snacks", 380, 14, 20, 30, "2027-04-15"],
  ["Good Day Cookies 200g", "Biscuits", 10, 48, 65, 25, "2026-12-20"],
  ["Tata Tea Gold 500g", "Beverages", 90, 210, 300, 12, ""],
  ["Aashirvaad Atta 5kg", "Staples", 210, 190, 260, 20, ""],
  ["Fortune Sunflower Oil 1L", "Staples", 180, 145, 195, 18, "2027-08-20"],
  ["Nestle Everyday Milk Powder", "Dairy", 75, 250, 340, 10, "2026-12-18"],
  ["Horlicks 500g", "Health Drinks", 60, 260, 360, 10, "2027-01-15"],
  ["Surf Excel 1kg", "Home Care", 145, 120, 160, 15, "2027-05-10"],
  ["Vim Dishwash Liquid", "Home Care", 130, 90, 125, 15, "2027-05-12"],
  ["Lux Soap 150g", "Personal Care", 280, 22, 35, 25, "2027-04-30"],
  ["Colgate Strong Teeth", "Personal Care", 230, 70, 95, 20, "2027-06-30"],
  ["Dove Shampoo 180ml", "Personal Care", 18, 150, 210, 25, "2026-12-19"],
  ["Kellogg's Cornflakes", "Breakfast", 110, 180, 250, 12, "2027-02-28"],
  ["Haldiram Bhujia 400g", "Snacks", 95, 115, 160, 15, "2026-12-25"],
  ["Dettol Handwash 250ml", "Personal Care", 110, 85, 120, 15, "2027-06-15"],
  ["Mango Juice 1L", "Beverages", 12, 75, 110, 15, "2026-12-12"],
  ["Eggs 30 Pack", "Dairy", 8, 180, 230, 10, "2026-12-14"],
];

const suppliers = [
  "Fresh Farms Wholesale",
  "Metro Staples Traders",
  "SnackHub Distributors",
  "Beverage World",
  "Personal Care Mart",
];

const rows = [
  ["Month", "Entry Type", "Date", "Product", "Category", "Quantity", "Cost Per Unit", "Selling Price", "Amount", "Payment Method", "Supplier", "Description", "Opening Stock", "Low Stock", "Expiry Date", "Cash Balance", "Bank Balance"],
];

for (const [name, category, stock, cost, price, lowStock, expiry] of products) {
  rows.push([
    "December 2026", "Opening Inventory", "2026-12-01", name, category, "",
    cost, price, stock * cost, "Cash", "", "Opening stock", stock, lowStock, expiry, "", "",
  ]);
}

rows.push([
  "December 2026", "Opening Balance", "2026-12-01", "", "", "", "", "", "",
  "", "", "Opening cash and bank balances", "", "", "", 50000, 100000,
]);

for (let index = 0; index < products.length; index += 1) {
  const product = products[index];
  const quantity = [100, 80, 150, 30, 120, 100, 80, 40, 120, 60][index] || 50;
  rows.push([
    "December 2026", "Purchase", `2026-12-${String(1 + (index % 7)).padStart(2, "0")}`,
    product[0], product[1], quantity, product[3], "", quantity * product[3],
    index % 3 === 0 ? "Cash" : index % 3 === 1 ? "UPI" : "Bank",
    suppliers[index % suppliers.length], "December stock purchase", "", "", "", "", "",
  ]);
}

const decemberSales = [
  ["Amul Gold Milk 1L", 90, "UPI"],
  ["Britannia Bread", 80, "Cash"],
  ["Tata Salt 1kg", 100, "UPI"],
  ["Basmati Rice 5kg", 25, "Bank"],
  ["Maggi 2-Minute Noodles", 120, "UPI"],
  ["Coca-Cola 750ml", 110, "Cash"],
  ["Parle-G 800g", 70, "UPI"],
  ["Kissan Tomato Ketchup 1kg", 8, "Cash"],
  ["Lays Classic 52g", 130, "UPI"],
  ["Good Day Cookies 200g", 20, "Cash"],
  ["Tata Tea Gold 500g", 45, "UPI"],
  ["Aashirvaad Atta 5kg", 60, "Bank"],
  ["Fortune Sunflower Oil 1L", 55, "UPI"],
  ["Nestle Everyday Milk Powder", 30, "Cash"],
  ["Horlicks 500g", 20, "UPI"],
  ["Surf Excel 1kg", 40, "Cash"],
  ["Vim Dishwash Liquid", 35, "UPI"],
  ["Lux Soap 150g", 70, "Cash"],
  ["Colgate Strong Teeth", 55, "UPI"],
  ["Dove Shampoo 180ml", 18, "Bank"],
  ["Kellogg's Cornflakes", 25, "UPI"],
  ["Haldiram Bhujia 400g", 40, "Cash"],
  ["Dettol Handwash 250ml", 35, "UPI"],
  ["Mango Juice 1L", 30, "Cash"],
  ["Eggs 30 Pack", 35, "UPI"],
];

decemberSales.forEach(([name, quantity, payment], index) => {
  const product = products.find((item) => item[0] === name);
  rows.push([
    "December 2026", "Sale", `2026-12-${String(1 + (index % 7)).padStart(2, "0")}`,
    name, product[1], quantity, product[3], product[4], quantity * product[4],
    payment, "", "December product sale", "", "", "", "", "",
  ]);
});

[
  ["2026-12-05", "Shop rent", "Rent", 18000],
  ["2026-12-04", "Electricity bill", "Utilities", 8000],
  ["2026-12-03", "Staff salary", "Wages", 25000],
  ["2026-12-02", "Emergency store repair", "Repairs", 21000],
  ["2026-12-06", "Delivery fuel", "Transport", 6000],
  ["2026-12-07", "Packaging and bags", "Other", 4500],
].forEach(([date, description, category, amount]) => {
  rows.push([
    "December 2026", "Expense", date, "", category, "", "", "", amount,
    "Bank", "", description, "", "", "", "", "",
  ]);
});

const workbook = XLSX.utils.book_new();
const worksheet = XLSX.utils.aoa_to_sheet(rows);
worksheet["!cols"] = [
  { wch: 16 }, { wch: 18 }, { wch: 12 }, { wch: 26 }, { wch: 14 },
  { wch: 10 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 14 },
  { wch: 24 }, { wch: 24 }, { wch: 14 }, { wch: 12 }, { wch: 12 },
  { wch: 14 }, { wch: 14 },
];
XLSX.utils.book_append_sheet(workbook, worksheet, "FRIP Fixed Demo Ledger");

mkdirSync(resolve("public"), { recursive: true });
const buffer = XLSX.write(workbook, { bookType: "xlsx", type: "buffer" });
writeFileSync(resolve("public", "FRIP-Single-Sheet-Demo.xlsx"), buffer);
console.log("Created public/FRIP-Single-Sheet-Demo.xlsx");
