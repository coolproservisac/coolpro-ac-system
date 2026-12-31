import React, { useState, useEffect, useRef, useMemo, useCallback, memo } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import * as L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import jsPDF from 'jspdf';
import { toPng } from 'html-to-image';
import { FIRESTORE_COLLECTION_KEYS, getFirebaseCollections, markInternalMessageRead, saveFirebaseCollection, saveTechnicianLocation, sendInternalMessage, subscribeFirebaseCollections, subscribeInternalMessages, subscribeTechnicianLocations, type InternalMessage, type TechnicianLocation } from './firebaseSync';
import {
  LayoutDashboard, Users, Wrench, Calendar, FileText, Package, 
  DollarSign, BarChart3, Settings, Phone, MapPin, Search, 
  Plus, Edit2, Trash2, CheckCircle2, Clock, XCircle, 
  ChevronRight, ChevronLeft, CalendarDays, Grid, List, TrendingUp, Award, Eye, Filter, Printer, Briefcase, UserCheck, MessageSquare, Camera, Star, Shield, UserPlus, Lock, Key, AlertTriangle, CheckSquare, Download, Send, AlertCircle, RotateCcw, RefreshCw, Database, ShieldCheck, Save,
  Upload, Image as ImageIcon, Link as LinkIcon, Sparkles, CreditCard, Sliders, Copy, Tag, Percent,
  LogIn, LogOut, EyeOff, User, Check, MessageCircle
} from 'lucide-react';

// --- INITIAL MOCK / SEED DATA ---
const INITIAL_SERVICE_TYPES = [
  { id: 'SRV-01', name: 'Cuci AC', category: 'Cuci', defaultFee: 150000, commissionType: 'fixed', commissionValue: 0, warrantyDays: 30, description: 'Pencucian indoor & outdoor jet cleaner standar.' },
  { id: 'SRV-02', name: 'Perawatan Berkala', category: 'Cuci', defaultFee: 200000, commissionType: 'fixed', commissionValue: 0, warrantyDays: 30, description: 'Maintenance 3-6 bulanan cek tekanan freon.' },
  { id: 'SRV-03', name: 'Perbaikan / Repair (On-Site Check)', category: 'Repair', defaultFee: 250000, commissionType: 'fixed', commissionValue: 0, warrantyDays: 90, description: 'Pemeriksaan di lokasi, diagnosa kerusakan, dan estimasi biaya.' },
  { id: 'SRV-04', name: 'Instalasi AC Baru', category: 'Instalasi', defaultFee: 350000, commissionType: 'fixed', commissionValue: 0, warrantyDays: 90, description: 'Pasang unit baru pipa & kabel standar.' },
  { id: 'SRV-05', name: 'Bongkar Pasang', category: 'Instalasi', defaultFee: 450000, commissionType: 'fixed', commissionValue: 0, warrantyDays: 90, description: 'Pindah lokasi unit AC lama ke tempat baru.' }
];

const INITIAL_TECHNICIANS = [
  { id: 'MGR-01', username: 'andiridwan', password: 'password123', name: 'Andi Ridwan', phone: '085111045960', roleType: 'Manager', specialty: 'manager', active: true, jobsCompleted: 0, rating: 5.0 },
  { id: 'TECH-01', username: 'threez', password: 'password123', name: 'Threez', phone: '', roleType: 'Teknisi Spesialis Cuci', specialty: 'cuci', commissionScheme: 'weekly_profit_share', active: true, jobsCompleted: 0, rating: 5.0 },
  { id: 'TECH-02', username: 'yeyen', password: 'password123', name: 'Yeyen', phone: '', roleType: 'Teknisi Spesialis Cuci', specialty: 'cuci', commissionScheme: 'per_service', active: true, jobsCompleted: 0, rating: 5.0 },
  { id: 'TECH-03', username: 'majid', password: 'password123', name: 'Majid', phone: '', roleType: 'Teknisi Spesialis Cuci', specialty: 'cuci', commissionScheme: 'per_service', active: true, jobsCompleted: 0, rating: 5.0 },
  { id: 'HELP-01', username: 'andricacing', password: 'password123', name: 'Andri Cacing', phone: '', roleType: 'Helper', specialty: 'helper', commissionScheme: 'per_service', active: true, jobsCompleted: 0, rating: 5.0 },
  { id: 'HELP-02', username: 'andri2', password: 'password123', name: 'Andri 2', phone: '', roleType: 'Helper', specialty: 'helper', commissionScheme: 'per_service', active: true, jobsCompleted: 0, rating: 5.0 },
  { id: 'HELP-03', username: 'rehan', password: 'password123', name: 'Rehan', phone: '', roleType: 'Helper', specialty: 'helper', commissionScheme: 'per_service', active: true, jobsCompleted: 0, rating: 5.0 },
];

const normalizePhone = (phone: string) => {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.startsWith('62')) return `0${digits.slice(2)}`;
  if (digits.startsWith('8')) return `0${digits}`;
  return digits;
};

const toWhatsAppPhone = (phone: string) => {
  const digits = (phone || '').replace(/\D/g, '');
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  return digits;
};

const compressPhotoToDataUrl = async (file: File): Promise<string> => {
  if (!file.type.startsWith('image/')) throw new Error('File harus berupa gambar.');

  const objectUrl = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Foto tidak dapat dibaca.'));
      image.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }

  const maxDataUrlLength = 80_000;
  let outputWidth = Math.min(800, image.naturalWidth);
  while (outputWidth >= 160) {
    const scale = outputWidth / image.naturalWidth;
    const canvas = document.createElement('canvas');
    canvas.width = outputWidth;
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas tidak tersedia untuk kompresi foto.');

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.65);
    if (dataUrl.length <= maxDataUrlLength) return dataUrl;
    outputWidth = Math.floor(outputWidth * 0.8);
  }

  throw new Error('Ukuran foto masih terlalu besar setelah dikompres.');
};

const INITIAL_CUSTOMERS = [
  { id: 'CUST-001', name: 'Ibu Siska Wijaya', phone: '08111222333', whatsapp: '08111222333', address: 'Jl. Sudirman Kav. 52-53, SCBD', district: 'Kebayoran Baru', city: 'Jakarta Selatan', mapLink: 'https://maps.google.com/?q=-6.225,106.805', notes: 'Apartemen lantai 15, parkir basement.', createdAt: '2026-01-10' },
  { id: 'CUST-002', name: 'Bapak Hendra Gunawan', phone: '08122333444', whatsapp: '08122333444', address: 'Jl. Pluit Karang Indah Blok M', district: 'Penjaringan', city: 'Jakarta Utara', mapLink: 'https://maps.google.com/?q=-6.125,106.790', notes: 'Rumah tinggal gerbang hitam.', createdAt: '2026-01-15' },
  { id: 'CUST-003', name: 'PT Maju Sejahtera', phone: '0215558888', whatsapp: '08133444555', address: 'Jl. HR Rasuna Said Blok X-2', district: 'Setiabudi', city: 'Jakarta Selatan', mapLink: 'https://maps.google.com/?q=-6.220,106.830', notes: 'Gedung kantor lantai 3 ruang meeting.', createdAt: '2026-02-01' }
];

const INITIAL_UNITS = [
  { id: 'UNIT-001', customerId: 'CUST-001', brand: 'Daikin', model: 'FTM25NV14', type: 'Split Wall', pk: '1 PK', serialNo: 'DK9982341', location: 'Kamar Utama', installDate: '2024-05-10', warrantyStatus: 'Aktif', warrantyExpiry: '2027-05-10', notes: 'AC inverter, filter baru diganti' },
  { id: 'UNIT-002', customerId: 'CUST-001', brand: 'Panasonic', model: 'CS-XU9WK', type: 'Split Wall', pk: '1 PK', serialNo: 'PS8872391', location: 'Ruang Keluarga', installDate: '2023-11-20', warrantyStatus: 'Habis', warrantyExpiry: '2024-11-20', notes: '' },
  { id: 'UNIT-003', customerId: 'CUST-002', brand: 'Sharp', model: 'AH-AP7ZS', type: 'Split Wall', pk: '0.75 PK', serialNo: 'SH1129384', location: 'Kamar Anak', installDate: '2025-01-05', warrantyStatus: 'Aktif', warrantyExpiry: '2028-01-05', notes: 'Pipa agak panjang (7 meter)' },
  { id: 'UNIT-004', customerId: 'CUST-003', brand: 'LG', model: 'B18END', type: 'Cassette', pk: '2 PK', serialNo: 'LG5543219', location: 'Ruang Direksi', installDate: '2025-06-15', warrantyStatus: 'Aktif', warrantyExpiry: '2028-06-15', notes: 'Perlu tangga tinggi saat cuci' }
];

const INITIAL_INVENTORY = [
  { id: 'PART-001', code: 'FREON-R32', name: 'Freon R32 (Tabung 3kg)', category: 'Freon', unit: 'Tabung', stock: 12, minStock: 3, buyPrice: 350000, sellPrice: 500000 },
  { id: 'PART-002', code: 'FREON-R410', name: 'Freon R410A (Tabung 3kg)', category: 'Freon', unit: 'Tabung', stock: 8, minStock: 2, buyPrice: 400000, sellPrice: 600000 },
  { id: 'PART-003', code: 'CAP-35', name: 'Kapasitor Kompresor 35uF', category: 'Sparepart', unit: 'Pcs', stock: 15, minStock: 5, buyPrice: 45000, sellPrice: 120000 },
  { id: 'PART-004', code: 'MCB-10A', name: 'MCB Schneider 10A', category: 'Elektrikal', unit: 'Pcs', stock: 20, minStock: 4, buyPrice: 60000, sellPrice: 135000 },
  { id: 'PART-005', code: 'PIPA-14', name: 'Pipa Tembaga 1/4 + 3/8 (Meter)', category: 'Material', unit: 'Meter', stock: 45, minStock: 10, buyPrice: 65000, sellPrice: 110000 },
  { id: 'UNIT-BARU-01', code: 'AC-BARU-DK1PK', name: 'Unit AC Daikin Split Inverter 1 PK (Baru)', category: 'AC Baru', unit: 'Unit', stock: 5, minStock: 2, buyPrice: 4300000, sellPrice: 5200000 },
  { id: 'UNIT-SEC-01', code: 'AC-SEC-PANA1PK', name: 'Unit AC Panasonic 1 PK Standar (Second Mulus Bergaransi)', category: 'AC Second', unit: 'Unit', stock: 3, minStock: 1, buyPrice: 1600000, sellPrice: 2400000 }
];

const INITIAL_DISCOUNTS = [
  {
    id: 'DISC-001',
    code: 'HEMAT10',
    name: 'Diskon Spesial 10%',
    type: 'percentage',
    value: 10,
    minSpend: 150000,
    maxDiscount: 50000,
    description: 'Potongan 10% maksimal Rp 50.000 dengan minimal order Rp 150.000.',
    active: true,
    createdAt: '2026-01-01'
  },
  {
    id: 'DISC-002',
    code: 'POTONG-25RB',
    name: 'Potongan Langsung Rp 25.000',
    type: 'nominal',
    value: 25000,
    minSpend: 150000,
    maxDiscount: 0,
    description: 'Potongan langsung senilai Rp 25.000 tanpa batas maksimal.',
    active: true,
    createdAt: '2026-01-05'
  },
  {
    id: 'DISC-003',
    code: 'DISKON-50RB',
    name: 'Voucher Cuci Akbar Rp 50.000',
    type: 'nominal',
    value: 50000,
    minSpend: 300000,
    maxDiscount: 0,
    description: 'Potongan Rp 50.000 untuk transaksi minimal Rp 300.000.',
    active: true,
    createdAt: '2026-02-01'
  },
  {
    id: 'DISC-004',
    code: 'PROMO-15PERSEN',
    name: 'Promo Cuci & Perawatan 15%',
    type: 'percentage',
    value: 15,
    minSpend: 250000,
    maxDiscount: 75000,
    description: 'Potongan 15% maksimal Rp 75.000 khusus servis rutin & perawatan.',
    active: true,
    createdAt: '2026-02-10'
  }
];

const INITIAL_WORK_ORDERS = [
  {
    id: 'WO-20261019-001',
    orderDate: '2026-10-19',
    customerId: 'CUST-001',
    unitId: 'UNIT-001',
    jobTypes: ['Cuci AC'],
    complaint: 'Cuci AC rutin kamar utama, hembusan angin melemah.',
    diagnosis: 'Debu tebal pada blower dan filter udara.',
    action: 'Pencucian indoor & outdoor jet cleaner serta sanitasi evaporator.',
    techNotes: 'AC kembali hembus dingin kencang, tekanan 155 psi stabil.',
    beforePhoto: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=400&q=80',
    afterPhoto: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80',
    partsUsed: [],
    serviceFee: 150000,
    partsFee: 0,
    discount: 0,
    totalCost: 150000,
    technicianId: 'TECH-01',
    helperId: 'HELP-01',
    scheduleDate: '2026-10-19',
    startTime: '09:00',
    endTime: '11:00',
    adminNotes: 'Pengerjaan Senin pagi SCBD.',
    status: 'Selesai',
    rating: 5,
    customerReview: 'Pekerjaan sangat bersih, lantai tidak becek sama sekali.',
    warrantyDays: 30,
    warrantyUsed: false,
    statusHistory: [
      { status: 'Permintaan baru', time: '2026-10-19 08:00' },
      { status: 'Selesai', time: '2026-10-19 10:45' }
    ]
  },
  {
    id: 'WO-20261020-001',
    orderDate: '2026-10-20',
    customerId: 'CUST-003',
    unitId: 'UNIT-004',
    jobTypes: ['Cuci AC', 'Perawatan Berkala'],
    complaint: 'AC Cassette kantor ruang direksi perlu dicuci berkala.',
    diagnosis: 'Filter cassette tersumbat debu halus, drain pan kotor.',
    action: 'Pencucian filter, drain pan, dan sirip pendingin outdoor.',
    techNotes: 'Pembuangan air lancar, suhu hembusan mencapai 18°C.',
    beforePhoto: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=400&q=80',
    afterPhoto: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80',
    partsUsed: [],
    serviceFee: 350000,
    partsFee: 0,
    discount: 0,
    totalCost: 350000,
    technicianId: 'TECH-01',
    helperId: 'HELP-01',
    scheduleDate: '2026-10-20',
    startTime: '13:00',
    endTime: '15:30',
    adminNotes: 'Gedung kantor SCBD Lantai 3.',
    status: 'Selesai',
    rating: 5,
    customerReview: 'Teknisi ramah dan komunikatif, hasil cuci rapi.',
    warrantyDays: 30,
    warrantyUsed: false,
    statusHistory: [
      { status: 'Permintaan baru', time: '2026-10-20 09:00' },
      { status: 'Selesai', time: '2026-10-20 15:15' }
    ]
  },
  {
    id: 'WO-20261021-001',
    orderDate: '2026-10-21',
    customerId: 'CUST-002',
    unitId: 'UNIT-003',
    jobTypes: ['Cuci AC'],
    complaint: 'Cuci berkala AC kamar anak.',
    diagnosis: 'Evaporator mulai kotor dan berlendir.',
    action: 'Pencucian jet cleaner kimia ramah lingkungan.',
    techNotes: 'AC beroperasi normal kembali, tidak berisik.',
    beforePhoto: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=400&q=80',
    afterPhoto: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80',
    partsUsed: [],
    serviceFee: 150000,
    partsFee: 0,
    discount: 0,
    totalCost: 150000,
    technicianId: 'TECH-02',
    scheduleDate: '2026-10-21',
    startTime: '10:00',
    endTime: '12:00',
    adminNotes: 'Pluit Karang Indah.',
    status: 'Selesai',
    rating: 4,
    customerReview: 'Pekerjaan cepat dan tepat waktu.',
    warrantyDays: 30,
    warrantyUsed: false,
    statusHistory: [
      { status: 'Permintaan baru', time: '2026-10-21 08:30' },
      { status: 'Selesai', time: '2026-10-21 11:45' }
    ]
  },
  {
    id: 'WO-20261022-001',
    orderDate: '2026-10-22',
    customerId: 'CUST-001',
    unitId: 'UNIT-002',
    jobTypes: ['Cuci AC'],
    complaint: 'AC ruang keluarga menetes air sedikit.',
    diagnosis: 'Selang drain pembuangan tersumbat lumut.',
    action: 'Tembak jet cleaner pada selang drain & cuci unit indoor.',
    techNotes: 'Drainase lancar 100%, tetesan air hilang total.',
    beforePhoto: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=400&q=80',
    afterPhoto: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80',
    partsUsed: [],
    serviceFee: 150000,
    partsFee: 0,
    discount: 0,
    totalCost: 150000,
    technicianId: 'TECH-01',
    scheduleDate: '2026-10-22',
    startTime: '14:00',
    endTime: '16:00',
    adminNotes: 'Pastikan bawa selang panjang.',
    status: 'Selesai',
    rating: 5,
    customerReview: 'Masalah bocor air langsung beres dalam setengah jam!',
    warrantyDays: 30,
    warrantyUsed: false,
    statusHistory: [
      { status: 'Permintaan baru', time: '2026-10-22 11:00' },
      { status: 'Selesai', time: '2026-10-22 15:40' }
    ]
  },
  {
    id: 'WO-20261023-001',
    orderDate: '2026-10-23',
    customerId: 'CUST-002',
    unitId: 'UNIT-003',
    jobTypes: ['Perawatan Berkala'],
    complaint: 'Pengecekan rutin sebelum akhir pekan.',
    diagnosis: 'Kondensor outdoor agak kotor terkena debu jalanan.',
    action: 'Pencucian kondensor outdoor dan cek arus listrik kompresor.',
    techNotes: 'Arus listrik stabil 2.4 Ampere, freon normal.',
    beforePhoto: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=400&q=80',
    afterPhoto: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80',
    partsUsed: [],
    serviceFee: 200000,
    partsFee: 0,
    discount: 0,
    totalCost: 200000,
    technicianId: 'TECH-01',
    scheduleDate: '2026-10-23',
    startTime: '09:30',
    endTime: '11:30',
    adminNotes: 'Jumat pagi.',
    status: 'Selesai',
    rating: 5,
    customerReview: 'Selalu puas dengan servis dari Coolpro AC.',
    warrantyDays: 30,
    warrantyUsed: false,
    statusHistory: [
      { status: 'Permintaan baru', time: '2026-10-23 08:00' },
      { status: 'Selesai', time: '2026-10-23 11:20' }
    ]
  },
  {
    id: 'WO-20261024-001',
    orderDate: '2026-10-24',
    customerId: 'CUST-002',
    unitId: 'UNIT-003',
    jobTypes: ['Cuci AC'],
    complaint: 'AC kurang dingin dan berdebu.',
    diagnosis: 'Filter evaporator kotor berdebu tebal.',
    action: 'Pencucian standar jet cleaner indoor dan outdoor.',
    techNotes: 'Selesai dicuci bersih, tekanan freon normal 150 psi.',
    beforePhoto: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=400&q=80',
    afterPhoto: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80',
    partsUsed: [],
    serviceFee: 150000,
    partsFee: 0,
    discount: 0,
    totalCost: 150000,
    technicianId: 'TECH-01',
    scheduleDate: '2026-10-24',
    startTime: '10:00',
    endTime: '12:00',
    adminNotes: 'Kemarin selesai tepat waktu.',
    status: 'Selesai',
    rating: 5,
    customerReview: 'Pelayanan sangat memuaskan, teknisi ramah dan AC dingin kembali.',
    warrantyDays: 30,
    warrantyUsed: false,
    statusHistory: [
      { status: 'Permintaan baru', time: '2026-10-24 08:00' },
      { status: 'Selesai', time: '2026-10-24 12:00' }
    ]
  },
  {
    id: 'WO-20261025-001',
    orderDate: '2026-10-25',
    customerId: 'CUST-001',
    unitId: 'UNIT-001',
    units: [
      { unitId: 'UNIT-001', serviceNames: ['Cuci AC'], serviceFee: 150000, notes: 'Kamar Utama' },
      { unitId: 'UNIT-002', serviceNames: ['Tambah Freon R32'], serviceFee: 200000, notes: 'Ruang Keluarga' }
    ],
    jobTypes: ['Cuci AC', 'Tambah Freon R32'],
    complaint: 'AC kamar utama kurang hembusan dan AC ruang keluarga kurang dingin.',
    diagnosis: 'Filter kotor berdebu dan tekanan freon unit ruang keluarga rendah.',
    action: 'Pencucian jet cleaner indoor/outdoor kamar utama dan pengisian freon R32 unit ruang keluarga.',
    techNotes: 'Kedua unit AC kini beroperasi optimal dan sangat dingin.',
    beforePhoto: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=400&q=80',
    afterPhoto: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80',
    partsUsed: [],
    serviceFee: 350000,
    partsFee: 0,
    discount: 0,
    totalCost: 350000,
    technicianId: 'TECH-01',
    helperId: 'HELP-01',
    scheduleDate: '2026-10-25',
    startTime: '09:00',
    endTime: '11:00',
    adminNotes: 'Pelanggan minta tepat jam 9 pagi.',
    status: 'Selesai',
    rating: 5,
    customerReview: 'Teknisi Budi sangat profesional.',
    warrantyDays: 30,
    warrantyUsed: false,
    statusHistory: [
      { status: 'Permintaan baru', time: '2026-10-25 08:00' },
      { status: 'Selesai', time: '2026-10-25 11:30' }
    ]
  },
  {
    id: 'WO-20261025-003',
    orderDate: '2026-10-25',
    customerId: 'CUST-003',
    unitId: 'UNIT-004',
    jobTypes: ['Cuci AC'],
    complaint: 'Cuci AC berkala split wall ruang tunggu.',
    diagnosis: 'Unit berdebu setelah renovasi kecil.',
    action: '',
    techNotes: '',
    beforePhoto: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=400&q=80',
    afterPhoto: '',
    partsUsed: [],
    serviceFee: 150000,
    partsFee: 0,
    discount: 0,
    totalCost: 150000,
    technicianId: 'TECH-01',
    helperId: 'HELP-01',
    scheduleDate: '2026-10-25',
    startTime: '14:00',
    endTime: '16:00',
    adminNotes: 'Siang hari ini.',
    status: 'Sedang dikerjakan',
    rating: 0,
    customerReview: '',
    warrantyDays: 30,
    warrantyUsed: false,
    statusHistory: [
      { status: 'Permintaan baru', time: '2026-10-25 12:00' },
      { status: 'Konfirmasi', time: '2026-10-25 12:30' },
      { status: 'Dalam perjalanan', time: '2026-10-25 13:20' },
      { status: 'Sedang dikerjakan', time: '2026-10-25 14:05' }
    ]
  },
  {
    id: 'WO-20261025-002',
    orderDate: '2026-10-25',
    customerId: 'CUST-002',
    unitId: 'UNIT-003',
    jobTypes: ['Perbaikan / Repair (On-Site Check)'],
    complaint: 'AC mati total / tidak mau nyala.',
    diagnosis: 'Kapasitor kompresor lemah dan out of range setelah pengecekan di lokasi.',
    action: 'Penggantian kapasitor 35uF.',
    techNotes: 'Kompresor kembali menyala normal.',
    beforePhoto: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=400&q=80',
    afterPhoto: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80',
    partsUsed: [{ partId: 'PART-003', qty: 1, name: 'Kapasitor Kompresor 35uF', price: 120000 }],
    serviceFee: 250000,
    partsFee: 120000,
    discount: 0,
    totalCost: 370000,
    technicianId: 'TECH-04',
    helperId: 'HELP-02',
    scheduleDate: '2026-10-25',
    startTime: '13:00',
    endTime: '15:00',
    adminNotes: 'Harap bawa tangga.',
    status: 'Disetujui Pelanggan',
    onSiteRequestNotes: 'Flushing & tambah oli Kompresor R32 & Isi Freon R32 Baru [Tambahan Layanan: Perbaikan / Repair (On-Site Check)]',
    onSiteRequestRead: true,
    customerApproved: true,
    adminApprovedForTech: true,
    rating: 0,
    customerReview: '',
    warrantyDays: 90,
    warrantyUsed: false,
    statusHistory: [
      { status: 'Permintaan baru', time: '2026-10-25 10:00' },
      { status: 'Menunggu Persetujuan Pelanggan', time: '2026-10-25 13:45' },
      { status: 'Disetujui Pelanggan', time: '2026-10-25 14:00' }
    ]
  },
  {
    id: 'WO-20261026-001',
    orderDate: '2026-10-25',
    customerId: 'CUST-003',
    unitId: 'UNIT-004',
    jobTypes: ['Perawatan Berkala'],
    complaint: 'Maintenance rutin 3 bulanan AC Kantor.',
    diagnosis: '',
    action: '',
    techNotes: '',
    beforePhoto: '',
    afterPhoto: '',
    partsUsed: [],
    serviceFee: 200000,
    partsFee: 0,
    discount: 0,
    totalCost: 200000,
    technicianId: 'TECH-02',
    scheduleDate: '2026-10-26',
    startTime: '10:00',
    endTime: '12:00',
    adminNotes: 'Jadwal untuk besok pagi.',
    status: 'Terjadwal',
    rating: 0,
    customerReview: '',
    warrantyDays: 30,
    warrantyUsed: false,
    statusHistory: [
      { status: 'Terjadwal', time: '2026-10-25 15:00' }
    ]
  },
  {
    id: 'WO-20261026-002',
    orderDate: '2026-10-25',
    customerId: 'CUST-001',
    unitId: 'UNIT-001',
    jobTypes: ['Cuci AC'],
    complaint: 'Jadwal cuci AC split tambahan.',
    diagnosis: '',
    action: '',
    techNotes: '',
    beforePhoto: '',
    afterPhoto: '',
    partsUsed: [],
    serviceFee: 150000,
    partsFee: 0,
    discount: 0,
    totalCost: 150000,
    technicianId: 'TECH-01',
    scheduleDate: '2026-10-26',
    startTime: '13:30',
    endTime: '15:30',
    adminNotes: 'Jadwal besok siang.',
    status: 'Terjadwal',
    rating: 0,
    customerReview: '',
    warrantyDays: 30,
    warrantyUsed: false,
    statusHistory: [
      { status: 'Terjadwal', time: '2026-10-25 16:00' }
    ]
  }
];

const INITIAL_INVOICES = [
  {
    id: 'INV-2026-001',
    woId: 'WO-20261022-001',
    customerId: 'CUST-001',
    date: '2026-10-22',
    dueDate: '2026-10-29',
    subtotal: 150000,
    partsFee: 0,
    discount: 0,
    total: 150000,
    status: 'Lunas',
    paymentMethod: 'Transfer BCA',
    paymentDate: '2026-10-22'
  },
  {
    id: 'INV-2026-002',
    woId: 'WO-20261025-001',
    customerId: 'CUST-001',
    date: '2026-10-25',
    dueDate: '2026-11-01',
    subtotal: 350000,
    partsFee: 0,
    discount: 0,
    total: 350000,
    status: 'Lunas',
    paymentMethod: 'Transfer BCA',
    paymentDate: '2026-10-25'
  },
  {
    id: 'INV-2026-003',
    woId: 'WO-20261024-001',
    customerId: 'CUST-002',
    date: '2026-10-24',
    dueDate: '2026-10-31',
    subtotal: 150000,
    partsFee: 0,
    discount: 0,
    total: 150000,
    status: 'Pending',
    paymentMethod: 'Cash / Tunai',
    paymentDate: ''
  },
  {
    id: 'INV-2026-004',
    woId: 'WO-20261020-001',
    customerId: 'CUST-003',
    date: '2026-10-20',
    dueDate: '2026-10-27',
    subtotal: 350000,
    partsFee: 0,
    discount: 0,
    total: 350000,
    status: 'Lunas',
    paymentMethod: 'Transfer Bank BCA',
    paymentDate: '2026-10-20'
  }
];

const PAID_INVOICE_WA_TEMPLATE = {
  id: 'TMP-INVOICE-PAID',
  title: 'Konfirmasi Lunas & Pembayaran Diterima',
  content: 'Halo Bapak/Ibu [NAMA_PELANGGAN], terima kasih telah menggunakan layanan Coolpro AC Jakarta.\nPembayaran untuk Invoice resmi ([NOMOR_INVOICE]) telah kami terima dan dinyatakan *LUNAS*.\n- Layanan/Jasa: [JENIS_JASA]\n- Tanggal Servis: [TANGGAL_SERVIS]\n- Total Tagihan: Rp [TOTAL_BIAYA]\n- Status: Lunas ([METODE_BAYAR])\nTerima kasih atas kepercayaannya. Jika ada kendala atau butuh bantuan seputar AC, silakan hubungi kami kembali via chat WhatsApp ini.'
};

const INITIAL_WHATSAPP_TEMPLATES = [
  {
    id: 'TMP-01',
    title: 'Pengingat Jadwal Servis Besok',
    content: 'Halo Bapak/Ibu [NAMA_PELANGGAN], kami dari Coolpro AC Jakarta ingin mengingatkan jadwal kunjungan servis AC ([JENIS_JASA]) untuk unit [MEREK_UNIT] di lokasi [LOKASI_UNIT] besok pada tanggal [TANGGAL] pukul [JAM_MULAI] WIB. Teknisi kami yang bertugas adalah [NAMA_TEKNISI]. Terima kasih.'
  },
  {
    id: 'TMP-02',
    title: 'Pengingat Cuci Rutin 3 Bulan',
    content: 'Halo Bapak/Ibu [NAMA_PELANGGAN], sudah 3 bulan sejak servis terakhir unit AC [MEREK_UNIT] di [LOKASI_UNIT]. Agar AC tetap dingin dan sejuk, yuk jadwalkan cuci berkala bersama Coolpro AC Jakarta!'
  },
  {
    id: 'TMP-03',
    title: 'Estimasi Biaya & Invoice Perbaikan (On-Site)',
    content: 'Halo Bapak/Ibu [NAMA_PELANGGAN], berikut adalah rincian estimasi biaya perbaikan dan suku cadang untuk unit AC [MEREK_UNIT] berdasarkan hasil pengecekan di lokasi:\n\n- Catatan Pengecekan / Tindakan: [CATATAN_LAPANGAN]\n- Layanan/Jasa: [JENIS_JASA] (Rp [BIAYA_JASA])\n- Suku Cadang: [NAMA_SPAREPART] (Rp [BIAYA_SPAREPART])\n- Total Tagihan: Rp [TOTAL_BIAYA]\n\nMohon konfirmasinya untuk melanjutkan perbaikan. Terima kasih!'
  },
  {
    id: 'TMP-04',
    title: 'Kirim Invoice Fisik & Tagihan Resmi',
    content: 'Halo Bapak/Ibu [NAMA_PELANGGAN], terima kasih telah menggunakan layanan Coolpro AC Jakarta. Berikut adalah rincian Invoice Resmi ([NOMOR_INVOICE]) untuk unit [MEREK_UNIT]:\n\n- Layanan/Jasa: [JENIS_JASA]\n- Tanggal Servis: [TANGGAL]\n- Total Tagihan: Rp [TOTAL_BIAYA]\n- Status: [STATUS_INVOICE]\n- Metode Bayar: [METODE_BAYAR]\n\n[INFO_PEMBAYARAN] Terima kasih atas kepercayaan Anda!'
  },
  {
    id: 'TMP-05',
    title: 'Permintaan Penilaian & Kepuasan Pelanggan',
    content: 'Halo Bapak/Ibu [NAMA_PELANGGAN], terima kasih telah menggunakan layanan Coolpro AC Jakarta ([JENIS_JASA]). Mohon kesediaannya untuk memberikan penilaian kepuasan (1-5 Bintang) dan ulasan atas kinerja teknisi kami [NAMA_TEKNISI]. Kepuasan Anda adalah prioritas kami!'
  },
  PAID_INVOICE_WA_TEMPLATE
];

const COOLPRO_PRESET_LOGO = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" rx="36" fill="%230f172a"/><circle cx="100" cy="100" r="76" fill="%2306b6d4" fill-opacity="0.15" stroke="%2306b6d4" stroke-width="4"/><path d="M100 45 L100 155 M45 100 L155 100 M62 62 L138 138 M62 138 L138 62" stroke="%2338bdf8" stroke-width="6" stroke-linecap="round"/><circle cx="100" cy="100" r="22" fill="%2306b6d4"/><path d="M92 92 L108 108 M108 92 L92 108" stroke="%230f172a" stroke-width="4" stroke-linecap="round"/><text x="100" y="186" font-family="system-ui,sans-serif" font-weight="900" font-size="16" fill="%2338bdf8" text-anchor="middle" letter-spacing="2">COOLPRO</text></svg>';

const INITIAL_COMPANY_SETTINGS = {
  name: 'Coolpro AC Jakarta',
  tagline: 'Solusi Lengkap Servis & Perawatan AC Terpercaya',
  phone: '021-55512345',
  whatsapp: '081199887766',
  email: 'support@coolprojakarta.com',
  address: 'Jl. Gatot Subroto No. 45, RT.1/RW.4, Kuningan Timur, Setiabudi',
  city: 'Jakarta Selatan, DKI Jakarta 12950',
  currency: 'IDR',
  timezone: 'Asia/Jakarta',
  dateMode: 'auto', // 'auto' (realtime WIB) | 'custom' (manual)
  customDate: '',
  customTime: '',
  logoUrl: COOLPRO_PRESET_LOGO,
  bankAccounts: [
    {
      id: 'BANK-01',
      bankName: 'BCA',
      accountNumber: '5410-8899-23',
      accountHolder: 'PT Coolpro Solusi Servisindo',
      isPrimary: true,
      notes: 'Rekening Utama Operasional'
    },
    {
      id: 'BANK-02',
      bankName: 'Mandiri',
      accountNumber: '137-00-9876543-2',
      accountHolder: 'PT Coolpro Solusi Servisindo',
      isPrimary: false,
      notes: 'Rekening Pembayaran Pelanggan'
    }
  ]
};

// Cached Intl formatters (module-level singletons to avoid re-creating Intl objects on every render)
const IDR_FORMATTER = new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0
});

const formatIDR = (num: number) => IDR_FORMATTER.format(num || 0);

const WIB_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

const WIB_TIME_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false
});

const WIB_FULL_DATE_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric'
});

const LOCAL_FULL_DATE_FORMATTER = new Intl.DateTimeFormat('id-ID', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric'
});

// Isolated live clock component: ticks every 1s locally WITHOUT re-rendering the entire App!
const LiveClockTime = memo(({
  isRealtime = true,
  staticTime = '12:00:00',
  className = ''
}: {
  isRealtime?: boolean;
  staticTime?: string;
  className?: string;
}) => {
  const [timeStr, setTimeStr] = useState<string>(() =>
    isRealtime ? WIB_TIME_FORMATTER.format(new Date()).replace(/\./g, ':') : staticTime
  );

  useEffect(() => {
    if (!isRealtime) {
      setTimeStr(staticTime);
      return;
    }
    setTimeStr(WIB_TIME_FORMATTER.format(new Date()).replace(/\./g, ':'));
    const timer = setInterval(() => {
      setTimeStr(WIB_TIME_FORMATTER.format(new Date()).replace(/\./g, ':'));
    }, 1000);
    return () => clearInterval(timer);
  }, [isRealtime, staticTime]);

  return <span className={className}>{timeStr} WIB</span>;
});

// Helper to get formatted System Date & Time (Realtime Asia/Jakarta WIB or Custom Simulation)
const getSystemDateTime = (companySettings?: any, tickDate?: Date) => {
  const isCustom = companySettings?.dateMode === 'custom' && !!companySettings?.customDate;
  
  if (isCustom) {
    const customDate = companySettings.customDate; // 'YYYY-MM-DD'
    const customTime = companySettings.customTime || '12:00';
    const [y, m, d] = customDate.split('-').map(Number);
    const [hh, mm] = customTime.split(':').map(Number);
    const dateObj = new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0);

    const fullDateLabel = LOCAL_FULL_DATE_FORMATTER.format(dateObj);

    return {
      dateStr: customDate,
      timeStr: `${customTime}:00`,
      timeShort: customTime,
      fullDateLabel,
      dateObj,
      isRealtime: false,
      modeLabel: 'Manual (Simulasi)'
    };
  }

  // Realtime in Asia/Jakarta (WIB)
  const now = tickDate || new Date();
  const parts = WIB_DATE_FORMATTER.format(now); // Produces 'YYYY-MM-DD'
  const [y, m, d] = parts.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  const timeStr = WIB_TIME_FORMATTER.format(now).replace(/\./g, ':');
  const timeShort = timeStr.slice(0, 5);
  const fullDateLabel = WIB_FULL_DATE_FORMATTER.format(now);

  return {
    dateStr: parts,
    timeStr,
    timeShort,
    fullDateLabel,
    dateObj,
    isRealtime: true,
    modeLabel: 'Otomatis Realtime (WIB)'
  };
};

const formatWhatsAppNumber = (phone: any) => {
  let clean = String(phone ?? '').replace(/\D/g, '');
  if (clean.startsWith('0')) {
    clean = '62' + clean.slice(1);
  }
  return clean;
};

// Build unique payment options per bank account (shared across InvoicesView & WorkOrdersView)
const buildBankPaymentOptions = (companySettings?: any) => {
  const rawAccounts = (companySettings?.bankAccounts && companySettings.bankAccounts.length > 0)
    ? companySettings.bankAccounts
    : INITIAL_COMPANY_SETTINGS.bankAccounts;

  const seenValues = new Set<string>();
  const opts = rawAccounts.map((b: any, idx: number) => {
    const bankName = String(b.bankName || 'Bank').trim();
    const accNum = String(b.accountNumber || '').trim();
    let val = accNum ? `Transfer ${bankName} (${accNum})` : `Transfer ${bankName}`;
    if (seenValues.has(val)) {
      const holder = String(b.accountHolder || idx + 1).trim();
      val = `${val} - ${holder}`;
    }
    seenValues.add(val);
    return {
      key: b.id || `bank-${idx}`,
      value: val,
      label: accNum ? `Transfer ${bankName} (${accNum})` : `Transfer ${bankName}`
    };
  });

  opts.push({ key: 'CASH', value: 'Cash / Tunai', label: 'Cash / Tunai' });
  opts.push({ key: 'QRIS', value: 'QRIS', label: 'QRIS' });
  return opts;
};

// Resolve payment method + bank account details from companySettings.bankAccounts dynamically
const resolvePaymentInstruction = (paymentMethod: any, companySettings?: any) => {
  const accounts = (companySettings?.bankAccounts && companySettings.bankAccounts.length > 0)
    ? companySettings.bankAccounts
    : INITIAL_COMPANY_SETTINGS.bankAccounts;

  const methodStr = String(paymentMethod || '').trim();
  const methodLower = methodStr.toLowerCase();
  const cleanMethodAlnum = methodLower.replace(/[^a-z0-9]/g, '');

  const formatAccountInfo = (acc: any) => {
    const bankName = String(acc?.bankName || 'Bank').trim();
    const accNum = String(acc?.accountNumber || '').trim();
    const holder = String(acc?.accountHolder || '').trim();
    return `${bankName}${accNum ? ` ${accNum}` : ''}${holder ? ` an. ${holder}` : ''}`.trim();
  };

  // 1. Exact/explicit Cash check first
  if (methodLower === 'cash / tunai' || methodLower === 'cash' || methodLower === 'tunai') {
    return {
      paymentMethodLabel: methodStr || 'Cash / Tunai',
      bankInfo: 'Cash / Tunai',
      bankNameOnly: 'Cash / Tunai',
      accountNumberOnly: 'Cash / Tunai',
      accountHolderOnly: companySettings?.name || 'Coolpro AC Jakarta',
      paymentSentence: 'Pembayaran dilakukan secara Tunai / Cash melalui teknisi atau kasir.'
    };
  }

  // 2. Match exact bank account when accountNumber is present in paymentMethod (handles multiple BCA/bank accounts!)
  const matchedByNumber = accounts.find((acc: any) => {
    const rawNum = String(acc?.accountNumber || '').trim();
    const cleanNum = rawNum.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!cleanNum || cleanNum.length < 3) return false;
    const bankLower = String(acc?.bankName || '').trim().toLowerCase();
    return cleanMethodAlnum.includes(cleanNum) && (!bankLower || methodLower.includes(bankLower));
  });

  if (matchedByNumber) {
    const info = formatAccountInfo(matchedByNumber);
    return {
      paymentMethodLabel: methodStr || `Transfer ${matchedByNumber.bankName} (${matchedByNumber.accountNumber})`,
      bankInfo: info,
      bankNameOnly: String(matchedByNumber.bankName || 'Bank').trim(),
      accountNumberOnly: String(matchedByNumber.accountNumber || '').trim() || '-',
      accountHolderOnly: String(matchedByNumber.accountHolder || companySettings?.name || 'Coolpro AC Jakarta').trim(),
      paymentSentence: `Pembayaran dapat ditransfer ke rekening ${info}.`
    };
  }

  // 3. QRIS check
  if (methodLower.includes('qris')) {
    return {
      paymentMethodLabel: methodStr || 'QRIS',
      bankInfo: 'QRIS',
      bankNameOnly: 'QRIS',
      accountNumberOnly: 'QRIS',
      accountHolderOnly: companySettings?.name || 'Coolpro AC Jakarta',
      paymentSentence: `Pembayaran dapat dilakukan melalui QRIS resmi ${companySettings?.name || 'Coolpro AC Jakarta'}.`
    };
  }

  // 4. Match by bank name substring (preferring primary account first for legacy labels like 'Transfer BCA')
  const sortedAccounts = [...accounts].sort((a: any, b: any) => (b?.isPrimary ? 1 : 0) - (a?.isPrimary ? 1 : 0));
  const matchedByBank = sortedAccounts.find((acc: any) => {
    const bankLower = String(acc?.bankName || '').trim().toLowerCase();
    return bankLower && methodLower.includes(bankLower);
  });

  if (matchedByBank) {
    const info = formatAccountInfo(matchedByBank);
    return {
      paymentMethodLabel: methodStr || `Transfer ${matchedByBank.bankName}${matchedByBank.accountNumber ? ` (${matchedByBank.accountNumber})` : ''}`,
      bankInfo: info,
      bankNameOnly: String(matchedByBank.bankName || 'Bank').trim(),
      accountNumberOnly: String(matchedByBank.accountNumber || '').trim() || '-',
      accountHolderOnly: String(matchedByBank.accountHolder || companySettings?.name || 'Coolpro AC Jakarta').trim(),
      paymentSentence: `Pembayaran dapat ditransfer ke rekening ${info}.`
    };
  }

  // 5. General Cash / Tunai fallback
  if (methodLower.includes('cash') || methodLower.includes('tunai')) {
    return {
      paymentMethodLabel: methodStr || 'Cash / Tunai',
      bankInfo: 'Cash / Tunai',
      bankNameOnly: 'Cash / Tunai',
      accountNumberOnly: 'Cash / Tunai',
      accountHolderOnly: companySettings?.name || 'Coolpro AC Jakarta',
      paymentSentence: 'Pembayaran dilakukan secara Tunai / Cash melalui teknisi atau kasir.'
    };
  }

  // 6. Default to primary bank account
  const fallbackAcc = sortedAccounts[0];
  if (fallbackAcc) {
    const info = formatAccountInfo(fallbackAcc);
    return {
      paymentMethodLabel: methodStr || `Transfer ${fallbackAcc.bankName}${fallbackAcc.accountNumber ? ` (${fallbackAcc.accountNumber})` : ''}`,
      bankInfo: info,
      bankNameOnly: String(fallbackAcc.bankName || 'Bank').trim(),
      accountNumberOnly: String(fallbackAcc.accountNumber || '').trim() || '-',
      accountHolderOnly: String(fallbackAcc.accountHolder || companySettings?.name || 'Coolpro AC Jakarta').trim(),
      paymentSentence: `Pembayaran dapat ditransfer ke rekening ${info}.`
    };
  }

  return {
    paymentMethodLabel: methodStr || 'Transfer Bank',
    bankInfo: methodStr || 'Transfer Bank',
    bankNameOnly: methodStr || 'Bank',
    accountNumberOnly: methodStr || '-',
    accountHolderOnly: companySettings?.name || 'Coolpro AC Jakarta',
    paymentSentence: `Metode pembayaran: ${methodStr || 'Transfer Bank'}.`
  };
};

// Apply dynamic payment variables and upgrade legacy/edited hardcoded bank lines at runtime (preserving localStorage)
const applyPaymentTemplateVars = (
  content: string,
  paymentMethod: any,
  companySettings?: any,
  options?: { ensurePaymentInfo?: boolean }
) => {
  const {
    paymentMethodLabel,
    bankInfo,
    bankNameOnly,
    accountNumberOnly,
    accountHolderOnly,
    paymentSentence
  } = resolvePaymentInstruction(paymentMethod, companySettings);

  const original = String(content || '');
  const hadExplicitVar = /\[(METODE_BAYAR|REKENING_PEMBAYARAN|NO_REKENING|NOMOR_REKENING|INFO_PEMBAYARAN|NAMA_BANK|ATAS_NAMA)\]/i.test(original);

  let text = original
    .replace(/\[METODE_BAYAR\]/g, paymentMethodLabel)
    .replace(/\[REKENING_PEMBAYARAN\]/g, bankInfo)
    .replace(/\[NO_REKENING\]/g, accountNumberOnly)
    .replace(/\[NOMOR_REKENING\]/g, accountNumberOnly)
    .replace(/\[NAMA_BANK\]/g, bankNameOnly)
    .replace(/\[ATAS_NAMA\]/g, accountHolderOnly)
    .replace(/\[INFO_PEMBAYARAN\]/g, paymentSentence);

  let replacedTransferText = false;

  // Replace hardcoded "- Metode Bayar: ..." and "- Rekening: ..." lines when not using template variables
  if (!/\[METODE_BAYAR\]/i.test(original)) {
    text = text.replace(/(^|\n)([ \t]*[-•*]?\s*Metode\s*(?:Pembayaran|Bayar)\s*:\s*)([^\n]*)/gi, (_, nl, prefix) => {
      replacedTransferText = true;
      return `${nl}${prefix}${paymentMethodLabel}`;
    });
  }
  if (!/\[(REKENING_PEMBAYARAN|NO_REKENING|NOMOR_REKENING)\]/i.test(original)) {
    text = text.replace(/(^|\n)([ \t]*[-•*]?\s*(?:No\.?\s*|Nomor\s*)?Rekening(?:\s*(?:Tujuan|Pembayaran|Transfer))?\s*:\s*)([^\n]*)/gi, (_, nl, prefix) => {
      replacedTransferText = true;
      return `${nl}${prefix}${bankInfo}`;
    });
  }

  // Replace ANY hardcoded transfer/payment instruction sentence (even if user previously edited the bank/number in template)
  if (!/\[INFO_PEMBAYARAN\]/i.test(original)) {
    const transferSentenceRegex = /(?:Pembayaran\s+(?:dapat\s+|bisa\s+)?(?:di)?transfer\s+ke(?:\s+rekening)?|Pembayaran\s+dapat\s+dilakukan\s+(?:melalui|via)\s+(?:transfer|QRIS|tunai|cash)|Pembayaran\s+dilakukan\s+secara\s+(?:Tunai|Cash)|(?:Silakan|Mohon)\s+(?:di)?transfer\s+ke(?:\s+rekening)?|Transfer\s+ke\s+rekening)\b[^\n]*?(?=\s*(?:\.\s*Terima\s+kasih|Terima\s+kasih|\n|$))/gi;
    text = text.replace(transferSentenceRegex, () => {
      replacedTransferText = true;
      return paymentSentence;
    });
    text = text.replace(/\.\.(?=\s|$)/g, '.');
    text = text.replace(/\.Terima kasih/gi, '. Terima kasih');

    // Also replace any remaining known bank accounts or hardcoded legacy numbers outside full transfer sentences
    if (!replacedTransferText) {
      const knownAccounts = [
        ...(companySettings?.bankAccounts || []),
        ...INITIAL_COMPANY_SETTINGS.bankAccounts,
        { bankName: 'BCA', accountNumber: '1234567890' },
        { bankName: 'BCA', accountNumber: '889-0123456-7' }
      ];
      for (const acc of knownAccounts) {
        const num = String(acc?.accountNumber || '').trim();
        if (!num || num.length < 4) continue;
        const escNum = num.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const escBank = String(acc?.bankName || '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (escBank) {
          const bankAndNumRegex = new RegExp(`(?:Bank\\s+)?${escBank}\\s*(?:No\\.?\\s*)?${escNum}(?:\\s*(?:an\\.?|a\\.n\\.?|a\\/n)\\s*[^\\n.,;!?]+(?:\\s+[^\\n.,;!?]+)?)?`, 'gi');
          if (bankAndNumRegex.test(text)) {
            text = text.replace(bankAndNumRegex, bankInfo);
            replacedTransferText = true;
          }
        }
        const numOnlyRegex = new RegExp(escNum, 'g');
        if (numOnlyRegex.test(text)) {
          text = text.replace(numOnlyRegex, accountNumberOnly);
          replacedTransferText = true;
        }
      }
    }
  }

  // If this is an invoice/billing message and template had neither payment variables nor transfer lines,
  // append payment details dynamically so changing Metode Bayar ALWAYS reflects in the WhatsApp preview!
  if (options?.ensurePaymentInfo && !hadExplicitVar && !replacedTransferText) {
    const block = `- Metode Bayar: ${paymentMethodLabel}\n${paymentSentence}`;
    if (/Terima kasih/i.test(text)) {
      text = text.replace(/(\s*)(Terima kasih)/i, `\n\n${block}\n\n$2`);
    } else {
      text = `${text.trim()}\n\n${block}`;
    }
  }

  return text;
};

// ==========================================
// COLLISION-FREE UNIQUE ID GENERATORS & LOSSLESS DEDUPLICATOR
// Ensures deleting/reordering records NEVER causes duplicate React keys or ID collisions.
// ==========================================
const generateNextSequentialId = (items: any[], prefix: string, padLen = 3): string => {
  const existingIds = new Set((items || []).map((item: any) => String(item?.id || '')));
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^${escaped}-(\\d+)$`);
  let maxNum = 0;
  for (const id of existingIds) {
    const match = regex.exec(id);
    if (match) {
      const num = parseInt(match[1], 10);
      if (!Number.isNaN(num) && num > maxNum) maxNum = num;
    }
  }
  let nextNum = maxNum + 1;
  let candidate = `${prefix}-${String(nextNum).padStart(padLen, '0')}`;
  while (existingIds.has(candidate)) {
    nextNum += 1;
    candidate = `${prefix}-${String(nextNum).padStart(padLen, '0')}`;
  }
  return candidate;
};

const generateNextWoId = (workOrders: any[], rawDate: string): string => {
  const existingIds = new Set((workOrders || []).map((w: any) => String(w?.id || '')));
  const datePrefix = `WO-${rawDate}-`;
  let maxSeq = 0;
  for (const id of existingIds) {
    if (id.startsWith(datePrefix)) {
      const num = parseInt(id.slice(datePrefix.length), 10);
      if (!Number.isNaN(num) && num > maxSeq) maxSeq = num;
    }
  }
  let nextSeq = Math.max(maxSeq + 1, (workOrders?.length || 0) + 1);
  let candidate = `${datePrefix}${String(nextSeq).padStart(3, '0')}`;
  while (existingIds.has(candidate)) {
    nextSeq += 1;
    candidate = `${datePrefix}${String(nextSeq).padStart(3, '0')}`;
  }
  return candidate;
};

const generateUniqueTimestampId = (items: any[], prefix: string, digits = 6): string => {
  const existingIds = new Set((items || []).map((item: any) => String(item?.id || '')));
  let suffix = Number(Date.now().toString().slice(-digits));
  let candidate = `${prefix}-${String(suffix).padStart(digits, '0')}`;
  while (existingIds.has(candidate)) {
    suffix += 1;
    candidate = `${prefix}-${String(suffix).padStart(digits, '0')}`;
  }
  return candidate;
};

// Resolves duplicate IDs already present in saved data WITHOUT deleting distinct user records:
// - Exact byte-for-byte identical clones with the same ID are collapsed losslessly.
// - Distinct records that collided on the same ID keep the 1st record's ID intact and assign the next free ID to the colliding record.
const sanitizeUniqueIds = (
  items: any[],
  prefix: string,
  padLen = 3,
  storageKey?: string
): any[] => {
  if (!Array.isArray(items) || items.length === 0) return Array.isArray(items) ? items : [];

  const allIds = new Set<string>();
  for (const it of items) {
    if (it && typeof it === 'object' && it.id) {
      allIds.add(String(it.id));
    }
  }

  const seenIds = new Set<string>();
  const seenPayloadsById = new Map<string, Set<string>>();
  let changed = false;
  const result: any[] = [];

  const allocateFreeId = (itemId: string) => {
    // Preserve WO-YYYYMMDD-NNN style if colliding item is a Work Order
    const woMatch = /^(WO-\d{8})-(\d+)$/.exec(itemId);
    if (woMatch) {
      const basePrefix = woMatch[1];
      let seq = parseInt(woMatch[2], 10) + 1;
      let candidate = `${basePrefix}-${String(seq).padStart(3, '0')}`;
      while (allIds.has(candidate) || seenIds.has(candidate)) {
        seq += 1;
        candidate = `${basePrefix}-${String(seq).padStart(3, '0')}`;
      }
      return candidate;
    }

    const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const seqRegex = new RegExp(`^${escaped}-(\\d+)$`);
    let maxNum = 0;
    for (const id of allIds) {
      const m = seqRegex.exec(id);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!Number.isNaN(n) && n > maxNum) maxNum = n;
      }
    }
    let nextNum = maxNum + 1;
    let candidate = `${prefix}-${String(nextNum).padStart(padLen, '0')}`;
    while (allIds.has(candidate) || seenIds.has(candidate)) {
      nextNum += 1;
      candidate = `${prefix}-${String(nextNum).padStart(padLen, '0')}`;
    }
    return candidate;
  };

  for (const item of items) {
    if (!item || typeof item !== 'object') {
      result.push(item);
      continue;
    }
    const origId = item.id ? String(item.id) : '';
    const serialized = JSON.stringify(item);

    if (origId && !seenIds.has(origId)) {
      seenIds.add(origId);
      const set = new Set<string>();
      set.add(serialized);
      seenPayloadsById.set(origId, set);
      result.push(item);
    } else {
      const existingPayloads = origId ? seenPayloadsById.get(origId) : undefined;
      if (existingPayloads && existingPayloads.has(serialized)) {
        // Exact duplicate clone of already-kept item -> skip losslessly
        changed = true;
        continue;
      }
      // Distinct record colliding on the same ID -> assign guaranteed free ID while keeping all data
      const newId = allocateFreeId(origId);
      allIds.add(newId);
      seenIds.add(newId);
      const updatedItem = { ...item, id: newId };
      const set = new Set<string>();
      set.add(JSON.stringify(updatedItem));
      seenPayloadsById.set(newId, set);
      result.push(updatedItem);
      changed = true;
    }
  }

  return result;
};

// ==========================================
// UNIVERSAL INVOICE GENERATOR & SYNCHRONIZER
// Automatically creates/syncs official invoices whenever Work Orders are completed ('Selesai')
// ==========================================
export const syncInvoiceForCompletedWo = (wo: any, currentInvoices: any[], todayStr?: string) => {
  const effectiveInvoices = Array.isArray(currentInvoices) ? [...currentInvoices] : [];
  if (!wo || wo.status !== 'Selesai') return effectiveInvoices;

  const existingIdx = effectiveInvoices.findIndex((i: any) => i.woId === wo.id);
  const nowStr = todayStr || new Date().toISOString().split('T')[0];

  const subtotal = Number(wo.serviceFee) || 0;
  const partsFee = Number(wo.partsFee) || 0;
  const discount = Number(wo.discount) || 0;
  const total = Number(wo.totalCost) || Math.max(0, subtotal + partsFee - discount);
  const discountsApplied = Array.isArray(wo.discountsApplied) ? wo.discountsApplied : [];

  if (existingIdx >= 0) {
    const existing = effectiveInvoices[existingIdx];
    effectiveInvoices[existingIdx] = {
      ...existing,
      customerId: wo.customerId || existing.customerId,
      subtotal,
      partsFee,
      discount,
      discountsApplied,
      total,
      date: existing.date || wo.scheduleDate || nowStr
    };
  } else {
    const existingInvIds = new Set(effectiveInvoices.map((i: any) => String(i?.id || '')));
    const baseInvId = `INV-2026-${String(wo.id).replace('WO-', '')}`;
    let invId = baseInvId;
    let suffix = 2;
    while (existingInvIds.has(invId)) {
      invId = `${baseInvId}-${suffix}`;
      suffix += 1;
    }
    const dueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const newInvoice = {
      id: invId,
      woId: wo.id,
      customerId: wo.customerId,
      date: wo.scheduleDate || nowStr,
      dueDate: dueDate,
      subtotal,
      partsFee,
      discount,
      discountsApplied,
      total,
      status: 'Belum Lunas',
      paymentMethod: 'Transfer BCA / Cash',
      paymentDate: ''
    };
    effectiveInvoices.unshift(newInvoice);
  }

  return effectiveInvoices;
};

export const syncAllCompletedWoInvoices = (wos: any[], currentInvoices: any[], todayStr?: string) => {
  let updatedInvoices = Array.isArray(currentInvoices) ? [...currentInvoices] : [];
  let changed = false;
  const nowStr = todayStr || new Date().toISOString().split('T')[0];

  (wos || []).forEach((wo: any) => {
    if (wo.status === 'Selesai') {
      const existingIdx = updatedInvoices.findIndex((i: any) => i.woId === wo.id);
      const subtotal = Number(wo.serviceFee) || 0;
      const partsFee = Number(wo.partsFee) || 0;
      const discount = Number(wo.discount) || 0;
      const total = Number(wo.totalCost) || Math.max(0, subtotal + partsFee - discount);
      const discountsApplied = Array.isArray(wo.discountsApplied) ? wo.discountsApplied : [];

      if (existingIdx >= 0) {
        const existing = updatedInvoices[existingIdx];
        if (
          existing.subtotal !== subtotal ||
          existing.partsFee !== partsFee ||
          existing.discount !== discount ||
          existing.total !== total ||
          !existing.discountsApplied ||
          existing.discountsApplied.length !== discountsApplied.length
        ) {
          updatedInvoices[existingIdx] = {
            ...existing,
            customerId: wo.customerId || existing.customerId,
            subtotal,
            partsFee,
            discount,
            discountsApplied,
            total,
            date: existing.date || wo.scheduleDate || nowStr
          };
          changed = true;
        }
      } else {
        const existingInvIds = new Set(updatedInvoices.map((i: any) => String(i?.id || '')));
        const baseInvId = `INV-2026-${String(wo.id).replace('WO-', '')}`;
        let invId = baseInvId;
        let suffix = 2;
        while (existingInvIds.has(invId)) {
          invId = `${baseInvId}-${suffix}`;
          suffix += 1;
        }
        const dueDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const newInvoice = {
          id: invId,
          woId: wo.id,
          customerId: wo.customerId,
          date: wo.scheduleDate || nowStr,
          dueDate: dueDate,
          subtotal,
          partsFee,
          discount,
          discountsApplied,
          total,
          status: 'Belum Lunas',
          paymentMethod: 'Transfer BCA / Cash',
          paymentDate: ''
        };
        updatedInvoices.unshift(newInvoice);
        changed = true;
      }
    }
  });

  return { updatedInvoices, changed };
};

// ==========================================
// 1. DASHBOARD VIEW
// ==========================================
const parseMapCoordinates = (mapLink?: string) => {
  if (!mapLink) return null;
  let source = String(mapLink);
  try {
    source = decodeURIComponent(source);
  } catch {
    source = String(mapLink);
  }
  const queryMatch = source.match(/[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/i);
  const atMatch = source.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  const placeMatch = source.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  const rawMatch = source.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
  const match = queryMatch || atMatch || placeMatch || rawMatch;
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
};

const workOrderTimeToMinutes = (startTime?: string) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(startTime || '').trim());
  if (!match) return Number.POSITIVE_INFINITY;
  return Number(match[1]) * 60 + Number(match[2]);
};

const compareWorkOrderSchedule = (first: any, second: any) => {
  const dateOrder = String(first.scheduleDate || '').localeCompare(String(second.scheduleDate || ''));
  if (dateOrder !== 0) return dateOrder;

  const timeOrder = workOrderTimeToMinutes(first.startTime) - workOrderTimeToMinutes(second.startTime);
  if (timeOrder !== 0) return timeOrder;

  return String(first.woNumber || first.id || '').localeCompare(
    String(second.woNumber || second.id || ''),
    undefined,
    { numeric: true, sensitivity: 'base' }
  );
};

const TECHNICIAN_MAP_COLORS = ['#0284c7', '#16a34a', '#9333ea', '#e11d48', '#0d9488', '#4f46e5', '#ca8a04', '#0891b2'];

const getTechnicianMapColor = (technicianId: string) => {
  const hash = Array.from(String(technicianId || '')).reduce((value, character) => (value * 31 + character.charCodeAt(0)) >>> 0, 0);
  return TECHNICIAN_MAP_COLORS[hash % TECHNICIAN_MAP_COLORS.length];
};

const getTechnicianInitials = (name: string) => {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'T';
  return (words.length > 1
    ? `${words[0][0]}${words[1][0]}`
    : `${words[0][0]}${words[0][1] || ''}`).toUpperCase();
};

const escapeMapHtml = (value: string) => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[character] || character));

function LiveTeamMap({ locations, workOrders, customers, technicians, todayStr, currentUser, role, className = '', locationWarning = '' }: any) {
  const mapElementRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const isFieldUser = role === 'Teknisi' || role === 'Helper';
  const visibleWorkOrders = (workOrders || []).filter((wo: any) =>
    wo.scheduleDate === todayStr && (!isFieldUser || String(wo.technicianId) === String(currentUser?.id))
  ).sort(compareWorkOrderSchedule);
  const activeLocations = (locations || []).filter((location: TechnicianLocation) =>
    location.isSharing && Number.isFinite(Number(location.lat)) && Number.isFinite(Number(location.lng))
  );

  useEffect(() => {
    if (!mapElementRef.current || mapRef.current) return;
    const map = L.map(mapElementRef.current, { scrollWheelZoom: true }).setView([-6.2, 106.8167], 11);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(map);
    mapRef.current = map;
    markerLayerRef.current = L.layerGroup().addTo(map);
    const invalidate = () => map.invalidateSize();
    const timer = window.setTimeout(invalidate, 100);
    const observer = new ResizeObserver(invalidate);
    observer.observe(mapElementRef.current);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = markerLayerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const bounds: L.LatLngExpression[] = [];

    activeLocations.forEach((location: TechnicianLocation) => {
      const position: L.LatLngExpression = [Number(location.lat), Number(location.lng)];
      const color = getTechnicianMapColor(location.technicianId);
      const initials = escapeMapHtml(getTechnicianInitials(location.name));
      const label = escapeMapHtml(location.name);
      const marker = L.marker(position, {
        icon: L.divIcon({
          className: 'coolpro-technician-map-icon',
          html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translateY(-5px)"><span style="display:flex;width:38px;height:38px;align-items:center;justify-content:center;border:3px solid #fff;border-radius:9999px;background:${color};box-shadow:0 2px 8px rgba(15,23,42,.35);color:#fff;font:bold 12px/1 system-ui,sans-serif">${initials}</span><span style="margin-top:2px;max-width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:4px;background:rgba(255,255,255,.94);padding:1px 4px;box-shadow:0 1px 4px rgba(15,23,42,.25);color:#0f172a;font:600 10px/14px system-ui,sans-serif">${label}</span></div>`,
          iconSize: [92, 56],
          iconAnchor: [46, 44],
          popupAnchor: [0, -42]
        })
      }).addTo(layer);
      const popup = document.createElement('div');
      const heading = document.createElement('strong');
      heading.textContent = location.name;
      const roleLine = document.createElement('div');
      roleLine.textContent = location.roleType || 'Teknisi';
      const timeLine = document.createElement('div');
      timeLine.textContent = `Update ${new Date(location.updatedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`;
      popup.append(heading, roleLine, timeLine);
      marker.bindPopup(popup);
      bounds.push(position);
    });

    visibleWorkOrders.forEach((wo: any) => {
      const customer = (customers || []).find((item: any) => item.id === wo.customerId);
      const coordinates = parseMapCoordinates(customer?.mapLink);
      if (!coordinates) return;
      const position: L.LatLngExpression = [coordinates.lat, coordinates.lng];
      const marker = L.circleMarker(position, {
        radius: 9,
        color: '#c2410c',
        weight: 3,
        fillColor: '#fb923c',
        fillOpacity: 0.95
      }).addTo(layer);
      const popup = document.createElement('div');
      const heading = document.createElement('strong');
      heading.textContent = customer?.name || wo.customerName || 'Customer';
      const schedule = document.createElement('div');
      schedule.textContent = `Jadwal ${wo.startTime || '--:--'} · ${wo.status || 'Terjadwal'}`;
      const navigation = document.createElement('a');
      navigation.href = `https://www.google.com/maps?q=${coordinates.lat},${coordinates.lng}`;
      navigation.target = '_blank';
      navigation.rel = 'noopener noreferrer';
      navigation.textContent = 'Navigasi Google Maps';
      navigation.style.display = 'inline-block';
      navigation.style.marginTop = '6px';
      navigation.style.color = '#0369a1';
      popup.append(heading, schedule, navigation);
      marker.bindPopup(popup);
      bounds.push(position);
    });

    if (bounds.length) map.fitBounds(L.latLngBounds(bounds), { padding: [30, 30], maxZoom: 14 });
    else map.setView([-6.2, 106.8167], 11);
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 100);
    return () => window.clearTimeout(resizeTimer);
  }, [activeLocations, visibleWorkOrders, customers]);

  return (
    <section className={`overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>
      {isFieldUser && locationWarning && <div role="alert" className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">{locationWarning}</div>}
      <div className="flex flex-col gap-1 border-b border-slate-200 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h3 className="font-bold text-slate-900">Peta Lokasi Tim &amp; Kunjungan Hari Ini</h3><p className="text-[11px] text-slate-500">Lokasi teknisi yang aktif berbagi dan titik customer dari jadwal hari ini.</p></div>
        <div className="flex gap-3 text-[10px] font-semibold text-slate-600"><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-full bg-cyan-500"/>Tim ({activeLocations.length})</span><span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-full bg-orange-500"/>Kunjungan ({visibleWorkOrders.filter((wo: any) => parseMapCoordinates(customers?.find((item: any) => item.id === wo.customerId)?.mapLink)).length})</span></div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_220px]">
        <div ref={mapElementRef} className="h-[400px] w-full bg-slate-100"/>
        <aside className="max-h-[400px] overflow-y-auto border-t border-slate-100 p-3 md:border-l md:border-t-0">
          <h4 className="mb-2 text-[10px] font-black uppercase tracking-wide text-slate-500">Teknisi GPS Aktif</h4>
          {activeLocations.length ? activeLocations.map((location: TechnicianLocation) => <div key={location.technicianId} className="flex items-start gap-2 border-b border-slate-100 py-2 last:border-0"><span className="mt-0.5 h-3 w-3 shrink-0 rounded-full border border-white shadow-sm" style={{ backgroundColor: getTechnicianMapColor(location.technicianId) }} aria-label={`Warna peta ${location.name}`}/><div><p className="text-xs font-bold text-slate-800">{location.name}</p><p className="text-[10px] text-slate-500">{location.roleType} · {new Date(location.updatedAt).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' })} WIB</p></div></div>) : <p className="text-xs text-slate-400">Belum ada teknisi yang membagikan lokasi.</p>}
        </aside>
      </div>
    </section>
  );
}

function DashboardView({ workOrders, customers, units, technicians, invoices, setActiveTab, formatIDR, todayStr, systemDateInfo, technicianLocations, currentUser, role }: any) {
  const currentToday = todayStr || '2026-10-25';
  const currentYear = getCurrentWibYear();
  const todayJobs = workOrders.filter((w: any) => w.scheduleDate === currentToday);
  const pendingJobs = workOrders.filter((w: any) => ['Permintaan baru', 'Menunggu penjadwalan', 'Terjadwal', 'Menunggu Persetujuan Pelanggan'].includes(w.status));
  const inProgressJobs = workOrders.filter((w: any) => ['Konfirmasi', 'Dalam perjalanan', 'Sedang dikerjakan', 'Disetujui Pelanggan'].includes(w.status));
  const completedJobs = workOrders.filter((w: any) => w.status === 'Selesai');

  const totalRevenue = invoices.filter((i: any) => i.status === 'Lunas' && financeDateMatchesYearMonth(getPaidIncomeDate(i), currentYear, 'all')).reduce((acc: number, curr: any) => acc + (Number(curr.total) || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-slate-900 to-slate-800 text-white p-6 rounded-2xl shadow-lg">
        <div>
          <span className="text-xs uppercase tracking-widest text-cyan-400 font-bold">Dashboard Utama</span>
          <h2 className="text-2xl font-black mt-1">Sistem Manajemen Coolpro AC Jakarta</h2>
          <p className="text-slate-300 text-sm mt-1">Kelola operasional teknisi, work order, CRM pelanggan, dan laporan servis HVAC.</p>
        </div>
        <div className="flex space-x-3">
          <button onClick={() => setActiveTab('workorders')} className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 px-4 py-2.5 rounded-xl text-xs font-bold shadow-md transition-all flex items-center space-x-2">
            <Plus className="w-4 h-4"/>
            <span>Buat Work Order Baru</span>
          </button>
        </div>
      </div>

      {/* Live System Time Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className={`p-2.5 rounded-xl ${systemDateInfo?.isRealtime ? 'bg-cyan-50 text-cyan-700' : 'bg-amber-50 text-amber-700'}`}>
            <Clock className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-xs font-bold text-slate-900">{systemDateInfo?.fullDateLabel || currentToday}</span>
              <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                systemDateInfo?.isRealtime ? 'bg-emerald-100 text-emerald-800 border border-emerald-200' : 'bg-amber-100 text-amber-800 border border-amber-200'
              }`}>
                {systemDateInfo?.modeLabel || 'Realtime WIB'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Waktu Operasional: <b className="font-mono text-slate-800"><LiveClockTime isRealtime={systemDateInfo?.isRealtime ?? true} staticTime={systemDateInfo?.timeStr || '12:00:00'} /></b> (Zona Waktu: Asia/Jakarta)
            </p>
          </div>
        </div>
        <button 
          onClick={() => setActiveTab('settings')}
          className="text-xs font-bold text-cyan-700 hover:text-cyan-800 bg-cyan-50 hover:bg-cyan-100 px-3 py-1.5 rounded-xl transition-all flex items-center space-x-1.5 self-start sm:self-auto cursor-pointer"
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>Atur Tanggal & Jam Sistem</span>
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Total Pelanggan</p>
          <p className="text-2xl font-black text-slate-900">{customers.length}</p>
          <p className="text-[11px] text-emerald-600 font-semibold">CRM Terdaftar</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Unit AC Terdaftar</p>
          <p className="text-2xl font-black text-slate-900">{units.length}</p>
          <p className="text-[11px] text-cyan-600 font-semibold">Indoor & Outdoor</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Pekerjaan Hari Ini</p>
          <p className="text-2xl font-black text-blue-600">{todayJobs.length}</p>
          <p className="text-[11px] text-slate-500 font-semibold">{currentToday}</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Pendapatan Lunas</p>
          <p className="text-xl font-black text-emerald-600 truncate">{formatIDR(totalRevenue)}</p>
          <p className="text-[11px] text-slate-500 font-semibold">Invoice lunas · Tahun {currentYear}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex justify-between items-center">
            <h3 className="font-bold text-slate-900 text-base">Work Order Terbaru</h3>
            <button onClick={() => setActiveTab('workorders')} className="text-xs font-bold text-cyan-600 hover:text-cyan-700">Lihat Semua →</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-400 uppercase font-semibold">
                  <th className="pb-3">No. WO</th>
                  <th className="pb-3">Pelanggan</th>
                  <th className="pb-3">Jenis Jasa</th>
                  <th className="pb-3">Jadwal</th>
                  <th className="pb-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {workOrders.slice(0, 5).map(wo => {
                  const cust = customers.find(c => c.id === wo.customerId);
                  const jobTypesStr = wo.jobTypes ? wo.jobTypes.join(', ') : (wo.jobType || '-');
                  return (
                    <tr key={wo.id} className="hover:bg-slate-50">
                      <td className="py-3 font-mono font-bold text-cyan-700">{wo.id}</td>
                      <td className="py-3 font-bold text-slate-800">{cust?.name || '-'}</td>
                      <td className="py-3 text-slate-600">{jobTypesStr}</td>
                      <td className="py-3 text-slate-600">{wo.scheduleDate}</td>
                      <td className="py-3">
                        <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${wo.status === 'Selesai' ? 'bg-emerald-100 text-emerald-800' : wo.status === 'Menunggu Persetujuan Pelanggan' ? 'bg-amber-100 text-amber-800 animate-pulse' : 'bg-blue-100 text-blue-800'}`}>
                          {wo.status}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <h3 className="font-bold text-slate-900 text-base">Status Ringkasan Tugas</h3>
          <div className="space-y-3">
            <div className="flex justify-between items-center p-3 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-xs font-bold text-slate-700">Pekerjaan Menunggu</span>
              <span className="text-sm font-black text-amber-600">{pendingJobs.length}</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-xs font-bold text-slate-700">Sedang Berlangsung</span>
              <span className="text-sm font-black text-cyan-600">{inProgressJobs.length}</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-xs font-bold text-slate-700">Selesai Dikerjakan</span>
              <span className="text-sm font-black text-emerald-600">{completedJobs.length}</span>
            </div>
          </div>
        </div>
      </div>
      <LiveTeamMap {...{ locations: technicianLocations, workOrders, customers, technicians, todayStr, currentUser, role }} />
    </div>
  );
}

// ==========================================
// 2. CUSTOMERS & UNITS VIEW
// ==========================================
// 2. CUSTOMERS VIEW (CRM Pelanggan & Database Unit AC with Edit & Delete)
// ==========================================
const JAKARTA_DISTRICTS: Record<string, string[]> = {
  'Jakarta Selatan': ['Cilandak', 'Jagakarsa', 'Kebayoran Baru', 'Kebayoran Lama', 'Mampang Prapatan', 'Pancoran', 'Pasar Minggu', 'Pesanggrahan', 'Setiabudi', 'Tebet'],
  'Jakarta Pusat': ['Cempaka Putih', 'Gambir', 'Johar Baru', 'Kemayoran', 'Menteng', 'Sawah Besar', 'Senen', 'Tanah Abang'],
  'Jakarta Barat': ['Cengkareng', 'Grogol Petamburan', 'Kalideres', 'Kebon Jeruk', 'Kembangan', 'Palmerah', 'Taman Sari', 'Tambora'],
  'Jakarta Timur': ['Cakung', 'Cipayung', 'Ciracas', 'Duren Sawit', 'Jatinegara', 'Kramat Jati', 'Makasar', 'Matraman', 'Pasar Rebo', 'Pulo Gadung'],
  'Jakarta Utara': ['Cilincing', 'Kelapa Gading', 'Koja', 'Pademangan', 'Penjaringan', 'Tanjung Priok']
};
const JAKARTA_CITIES = Object.keys(JAKARTA_DISTRICTS);
const AC_BRANDS = ['Daikin', 'Panasonic', 'Sharp', 'LG', 'Samsung', 'Gree', 'Aqua', 'Midea', 'TCL', 'Polytron', 'Changhong', 'Mitsubishi Electric', 'Toshiba', 'Hisense', 'Haier', 'Aux', 'Electrolux', 'Sanken', 'York', 'Fujitsu', 'Hitachi', 'Carrier', 'Flife', 'Bestlife', 'Reiwa', 'Akari', 'Uchida', 'Uchiyama'];
const OTHER_AC_BRAND = '__other_ac_brand__';

function CustomersView({ customers, units, setCustomers, setUnits, workOrders = [], showToast }: any) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCust, setSelectedCust] = useState<any>(null);
  const [showAddCustModal, setShowAddCustModal] = useState(false);
  const [showAddUnitModal, setShowAddUnitModal] = useState(false);

  // Edit and Delete states for Customer
  const [editingCust, setEditingCust] = useState<any>(null);
  const [custToDelete, setCustToDelete] = useState<any>(null);

  // Edit and Delete states for AC Unit
  const [editingUnit, setEditingUnit] = useState<any>(null);
  const [unitToDelete, setUnitToDelete] = useState<any>(null);
  const [isAddingCustomBrand, setIsAddingCustomBrand] = useState(false);
  const [newBrandInput, setNewBrandInput] = useState('');
  const availableAcBrands = Array.from(new Map([...AC_BRANDS, ...units.map((unit: any) => unit.brand).filter(Boolean)]
    .map(brand => [brand.toLowerCase(), brand])).values());

  // Form states
  const [formCust, setFormCust] = useState({
    name: '',
    phone: '',
    whatsapp: '',
    address: '',
    district: '',
    city: 'Jakarta Selatan',
    mapLink: '',
    notes: ''
  });

  const [formEditCust, setFormEditCust] = useState({
    id: '',
    name: '',
    phone: '',
    whatsapp: '',
    address: '',
    district: '',
    city: 'Jakarta Selatan',
    mapLink: '',
    notes: ''
  });

  const [formUnit, setFormUnit] = useState({
    brand: '',
    model: '',
    type: 'Split Wall',
    pk: '1 PK',
    serialNo: '',
    location: 'Rumah',
    installDate: '',
    warrantyStatus: 'Aktif',
    warrantyExpiry: '',
    notes: ''
  });

  const [formEditUnit, setFormEditUnit] = useState({
    id: '',
    customerId: '',
    brand: '',
    model: '',
    type: 'Split Wall',
    pk: '1 PK',
    serialNo: '',
    location: 'Rumah',
    installDate: '',
    warrantyStatus: 'Aktif',
    warrantyExpiry: '',
    notes: ''
  });

  const filteredCustomers = customers.filter((c: any) => 
    c.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    c.phone.includes(searchQuery) || 
    (c.address && c.address.toLowerCase().includes(searchQuery.toLowerCase())) ||
    (c.district && c.district.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  // Keep selectedCust in sync if customer data changes
  useEffect(() => {
    if (selectedCust) {
      const refreshed = customers.find((c: any) => c.id === selectedCust.id);
      if (refreshed) {
        setSelectedCust(refreshed);
      } else if (customers.length > 0) {
        setSelectedCust(customers[0]);
      } else {
        setSelectedCust(null);
      }
    } else if (customers.length > 0 && !selectedCust) {
      setSelectedCust(customers[0]);
    }
  }, [customers]);

  // --- CUSTOMER ACTIONS ---
  const handleSaveCust = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formCust.name.trim() || !formCust.phone.trim()) {
      showToast('Nama dan nomor telepon pelanggan wajib diisi!', 'error');
      return;
    }
    const newCust = {
      id: generateNextSequentialId(customers, 'CUST', 3),
      name: formCust.name.trim(),
      phone: formCust.phone.trim(),
      whatsapp: formCust.whatsapp.trim() || formCust.phone.trim(),
      address: formCust.address.trim(),
      district: formCust.district.trim(),
      city: formCust.city.trim() || 'Jakarta Selatan',
      mapLink: formCust.mapLink.trim(),
      notes: formCust.notes.trim(),
      createdAt: new Date().toISOString().split('T')[0]
    };
    const updated = [newCust, ...customers];
    setCustomers(updated);
    setSelectedCust(newCust);
    setShowAddCustModal(false);
    setFormCust({ name: '', phone: '', whatsapp: '', address: '', district: '', city: 'Jakarta Selatan', mapLink: '', notes: '' });
    showToast(`Pelanggan "${newCust.name}" berhasil ditambahkan!`);
  };

  const handleOpenEditCust = (cust: any) => {
    setEditingCust(cust);
    setFormEditCust({
      id: cust.id,
      name: cust.name || '',
      phone: cust.phone || '',
      whatsapp: cust.whatsapp || cust.phone || '',
      address: cust.address || '',
      district: cust.district || '',
      city: cust.city || 'Jakarta Selatan',
      mapLink: cust.mapLink || '',
      notes: cust.notes || ''
    });
  };

  const handleSaveEditCust = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formEditCust.name.trim() || !formEditCust.phone.trim()) {
      showToast('Nama dan nomor telepon pelanggan wajib diisi!', 'error');
      return;
    }
    const updated = customers.map((c: any) => {
      if (c.id === formEditCust.id) {
        return {
          ...c,
          name: formEditCust.name.trim(),
          phone: formEditCust.phone.trim(),
          whatsapp: formEditCust.whatsapp.trim() || formEditCust.phone.trim(),
          address: formEditCust.address.trim(),
          district: formEditCust.district.trim(),
          city: formEditCust.city.trim(),
          mapLink: formEditCust.mapLink.trim(),
          notes: formEditCust.notes.trim()
        };
      }
      return c;
    });
    setCustomers(updated);
    if (selectedCust?.id === formEditCust.id) {
      setSelectedCust({
        ...selectedCust,
        name: formEditCust.name.trim(),
        phone: formEditCust.phone.trim(),
        whatsapp: formEditCust.whatsapp.trim() || formEditCust.phone.trim(),
        address: formEditCust.address.trim(),
        district: formEditCust.district.trim(),
        city: formEditCust.city.trim(),
        mapLink: formEditCust.mapLink.trim(),
        notes: formEditCust.notes.trim()
      });
    }
    setEditingCust(null);
    showToast(`Data pelanggan "${formEditCust.name}" berhasil diperbarui!`);
  };

  const handleConfirmDeleteCust = () => {
    if (!custToDelete) return;
    const targetId = custToDelete.id;
    const targetName = custToDelete.name;

    // Remove customer
    const updatedCusts = customers.filter((c: any) => c.id !== targetId);
    setCustomers(updatedCusts);

    // Also remove associated units of this customer
    const updatedUnits = units.filter((u: any) => u.customerId !== targetId);
    setUnits(updatedUnits);

    if (selectedCust?.id === targetId) {
      setSelectedCust(updatedCusts.length > 0 ? updatedCusts[0] : null);
    }
    setCustToDelete(null);
    showToast(`Pelanggan "${targetName}" dan unit terkait berhasil dihapus.`, 'info');
  };

  const handleOpenAddUnit = () => {
    setIsAddingCustomBrand(false);
    setNewBrandInput('');
    setShowAddUnitModal(true);
  };

  // --- AC UNIT ACTIONS ---
  const handleSaveUnit = (e: React.FormEvent) => {
    e.preventDefault();
    const brandToSave = isAddingCustomBrand ? newBrandInput.trim() : formUnit.brand.trim();
    if (!selectedCust || !brandToSave) {
      showToast('Pilih pelanggan dan tentukan merek AC!', 'error');
      return;
    }
    const newUnit = {
      id: generateNextSequentialId(units, 'UNIT', 3),
      customerId: selectedCust.id,
      brand: brandToSave,
      model: formUnit.model.trim() || 'Standar',
      type: formUnit.type,
      pk: formUnit.pk,
      serialNo: formUnit.serialNo.trim(),
      location: formUnit.location.trim() || 'Kamar Utama',
      installDate: formUnit.installDate || new Date().toISOString().split('T')[0],
      warrantyStatus: formUnit.warrantyStatus || 'Aktif',
      warrantyExpiry: formUnit.warrantyExpiry || new Date(Date.now() + 365*3*24*60*60*1000).toISOString().split('T')[0],
      notes: formUnit.notes.trim()
    };
    setUnits([...units, newUnit]);
    setShowAddUnitModal(false);
    setFormUnit({
      brand: '',
      model: '',
      type: 'Split Wall',
      pk: '1 PK',
      serialNo: '',
      location: 'Rumah',
      installDate: '',
      warrantyStatus: 'Aktif',
      warrantyExpiry: '',
      notes: ''
    });
    setIsAddingCustomBrand(false);
    setNewBrandInput('');
    showToast(`Unit AC ${newUnit.brand} (${newUnit.location}) berhasil didaftarkan!`);
  };

  const handleOpenEditUnit = (unit: any) => {
    setEditingUnit(unit);
    setIsAddingCustomBrand(false);
    setNewBrandInput('');
    setFormEditUnit({
      id: unit.id,
      customerId: unit.customerId,
      brand: unit.brand || '',
      model: unit.model || '',
      type: unit.type || 'Split Wall',
      pk: unit.pk || '1 PK',
      serialNo: unit.serialNo || '',
      location: unit.location || 'Rumah',
      installDate: unit.installDate || '',
      warrantyStatus: unit.warrantyStatus || 'Aktif',
      warrantyExpiry: unit.warrantyExpiry || '',
      notes: unit.notes || ''
    });
  };

  const handleSaveEditUnit = (e: React.FormEvent) => {
    e.preventDefault();
    const brandToSave = isAddingCustomBrand ? newBrandInput.trim() : formEditUnit.brand.trim();
    if (!brandToSave) {
      showToast('Merek AC wajib diisi!', 'error');
      return;
    }
    const updated = units.map((u: any) => {
      if (u.id === formEditUnit.id) {
        return {
          ...u,
          brand: brandToSave,
          model: formEditUnit.model.trim() || 'Standar',
          type: formEditUnit.type,
          pk: formEditUnit.pk,
          serialNo: formEditUnit.serialNo.trim(),
          location: formEditUnit.location.trim() || 'Kamar Utama',
          installDate: formEditUnit.installDate,
          warrantyStatus: formEditUnit.warrantyStatus,
          warrantyExpiry: formEditUnit.warrantyExpiry,
          notes: formEditUnit.notes.trim()
        };
      }
      return u;
    });
    setUnits(updated);
    setEditingUnit(null);
    setIsAddingCustomBrand(false);
    setNewBrandInput('');
    showToast(`Spesifikasi Unit AC "${brandToSave} - ${formEditUnit.location}" berhasil diperbarui!`);
  };

  const handleConfirmDeleteUnit = () => {
    if (!unitToDelete) return;
    const targetId = unitToDelete.id;
    const targetBrand = unitToDelete.brand;
    const targetLoc = unitToDelete.location;

    const updated = units.filter((u: any) => u.id !== targetId);
    setUnits(updated);
    setUnitToDelete(null);
    showToast(`Unit AC ${targetBrand} (${targetLoc}) berhasil dihapus.`, 'info');
  };

  return (
    <div className="space-y-6">
      {/* Header and Statistics Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">CRM Pelanggan & Database Unit AC</h2>
          <p className="text-xs text-slate-500">
            Kelola data pelanggan, perbarui kontak & alamat, serta kelola inventaris unit AC terpasang.
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <button 
            type="button"
            onClick={() => setShowAddCustModal(true)} 
            className="bg-cyan-600 hover:bg-cyan-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-md flex items-center space-x-2 transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4"/>
            <span>Tambah Pelanggan Baru</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Customer Directory */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Daftar Pelanggan ({customers.length})
            </span>
            <span className="text-[11px] font-semibold text-cyan-700 bg-cyan-50 px-2.5 py-0.5 rounded-full border border-cyan-200">
              {units.length} Total Unit AC
            </span>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5"/>
            <input 
              type="text" 
              placeholder="Cari nama, telp, alamat, kecamatan..." 
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-xs focus:outline-none focus:border-cyan-500 font-medium"
            />
          </div>

          <div className="space-y-2.5 max-h-[580px] overflow-y-auto pr-1">
            {filteredCustomers.length === 0 ? (
              <div className="p-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
                <p className="text-slate-400 text-xs">Tidak ada data pelanggan yang cocok.</p>
              </div>
            ) : (
              filteredCustomers.map((cust: any) => {
                const custUnitCount = units.filter((u: any) => u.customerId === cust.id).length;
                const isSelected = selectedCust?.id === cust.id;
                return (
                  <div 
                    key={cust.id} 
                    onClick={() => setSelectedCust(cust)}
                    className={`p-3.5 rounded-xl border transition-all cursor-pointer relative group ${
                      isSelected 
                        ? 'bg-cyan-50/80 border-cyan-500 shadow-sm ring-1 ring-cyan-500/30' 
                        : 'bg-white border-slate-200 hover:bg-slate-50 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex justify-between items-start">
                      <div className="pr-2">
                        <h4 className="font-bold text-slate-900 text-sm flex items-center space-x-1.5">
                          <span>{cust.name}</span>
                        </h4>
                        <p className="text-xs text-slate-500 font-medium mt-0.5">{cust.phone}</p>
                      </div>
                      <span className="text-[10px] font-mono font-bold text-cyan-700 bg-white border border-cyan-200 px-2 py-0.5 rounded shrink-0">
                        {cust.id}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 mt-2 line-clamp-1">
                      {cust.address ? `${cust.address}, ${cust.district || ''}` : 'Alamat belum diisi'}
                    </p>

                    <div className="mt-2.5 pt-2 border-t border-slate-200/60 flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                        {custUnitCount} Unit AC
                      </span>

                      {/* Quick Action Buttons on Card */}
                      <div className="flex items-center space-x-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEditCust(cust);
                          }}
                          className="p-1.5 text-slate-500 hover:text-cyan-700 hover:bg-cyan-100/70 rounded-lg transition-all cursor-pointer"
                          title="Edit Pelanggan Ini"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCustToDelete(cust);
                          }}
                          className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-100/70 rounded-lg transition-all cursor-pointer"
                          title="Hapus Pelanggan Ini"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Customer Details & AC Unit Database */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
          {selectedCust ? (
            <div className="space-y-6">
              {/* Customer Profile Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between pb-5 border-b border-slate-200 gap-4">
                <div>
                  <div className="flex items-center space-x-2">
                    <span className="text-xs font-mono font-bold text-cyan-700 bg-cyan-50 px-2.5 py-1 rounded border border-cyan-200">
                      {selectedCust.id}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-400">
                      Terdaftar: {selectedCust.createdAt || 'Aktif'}
                    </span>
                  </div>
                  <h3 className="text-2xl font-black text-slate-900 mt-2">{selectedCust.name}</h3>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1 text-xs text-slate-600">
                    <span className="flex items-center space-x-1 font-medium">
                      <Phone className="w-3.5 h-3.5 text-cyan-600" />
                      <span>{selectedCust.phone}</span>
                    </span>
                    {selectedCust.whatsapp && selectedCust.whatsapp !== selectedCust.phone && (
                      <span className="text-slate-400">| WA: {selectedCust.whatsapp}</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-1.5 flex items-start space-x-1">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>{selectedCust.address}, {selectedCust.district}, {selectedCust.city}</span>
                  </p>
                  {selectedCust.notes && (
                    <div className="mt-2 text-xs bg-amber-50 text-amber-900 border border-amber-200 p-2.5 rounded-xl font-medium">
                      <span className="font-bold">Catatan Pelanggan:</span> {selectedCust.notes}
                    </div>
                  )}
                </div>

                {/* Header Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a 
                    href={`https://wa.me/${formatWhatsAppNumber(selectedCust.whatsapp || selectedCust.phone)}?text=Halo%20${encodeURIComponent(selectedCust.name)},%20kami%20dari%20Coolpro%20AC%20Jakarta.`} 
                    target="_blank" 
                    rel="noreferrer" 
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center space-x-1.5 shadow-sm transition-all"
                  >
                    <Phone className="w-3.5 h-3.5"/>
                    <span>WhatsApp</span>
                  </a>
                  {selectedCust.mapLink && (
                    <a 
                      href={selectedCust.mapLink} 
                      target="_blank" 
                      rel="noreferrer" 
                      className="px-3.5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-xl text-xs flex items-center space-x-1.5 shadow-sm transition-all"
                    >
                      <MapPin className="w-3.5 h-3.5"/>
                      <span>Shareloc</span>
                    </a>
                  )}
                  {/* EDIT CUSTOMER BUTTON */}
                  <button 
                    type="button"
                    onClick={() => handleOpenEditCust(selectedCust)}
                    className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 text-white font-bold rounded-xl text-xs flex items-center space-x-1.5 shadow-sm transition-all cursor-pointer"
                    title="Edit Profil & Kontak Pelanggan"
                  >
                    <Edit2 className="w-3.5 h-3.5"/>
                    <span>Edit Data</span>
                  </button>
                  {/* DELETE CUSTOMER BUTTON */}
                  <button 
                    type="button"
                    onClick={() => setCustToDelete(selectedCust)}
                    className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 hover:text-rose-800 border border-rose-200 font-bold rounded-xl text-xs flex items-center space-x-1.5 shadow-sm transition-all cursor-pointer"
                    title="Hapus Pelanggan & Unit Terdaftar"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-rose-600"/>
                    <span>Hapus Pelanggan</span>
                  </button>
                </div>
              </div>

              {/* AC Units Section */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-slate-900 text-base">
                      Daftar Unit AC Milik Pelanggan ({units.filter((u: any) => u.customerId === selectedCust.id).length})
                    </h4>
                    <p className="text-xs text-slate-500">
                      Semua unit AC terdaftar akan otomatis muncul saat membuat Work Order baru, SPK, dan Invoice.
                    </p>
                  </div>
                  <button 
                    type="button"
                    onClick={handleOpenAddUnit}
                    className="bg-slate-900 hover:bg-slate-800 text-white px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-sm transition-all cursor-pointer self-start sm:self-auto"
                  >
                    <Plus className="w-4 h-4 text-cyan-400"/>
                    <span>Tambah Unit AC</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {units.filter((u: any) => u.customerId === selectedCust.id).length === 0 ? (
                    <div className="col-span-full p-8 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-300 space-y-2">
                      <p className="text-slate-500 text-xs font-medium">
                        Belum ada unit AC terdaftar untuk pelanggan ini.
                      </p>
                      <button 
                        type="button" 
                        onClick={handleOpenAddUnit}
                        className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl text-xs font-bold inline-flex items-center space-x-1.5 shadow-sm cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Daftarkan Unit AC Pertama</span>
                      </button>
                    </div>
                  ) : (
                    units.filter((u: any) => u.customerId === selectedCust.id).map((unit: any) => (
                      <div 
                        key={unit.id} 
                        className="bg-slate-50 rounded-2xl border border-slate-200 p-4 space-y-3 hover:border-slate-300 transition-all flex flex-col justify-between"
                      >
                        <div className="space-y-2">
                          <div className="flex justify-between items-start">
                            <div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[10px] font-mono font-bold text-cyan-700 bg-cyan-100/60 px-2 py-0.5 rounded border border-cyan-200">
                                  {unit.id}
                                </span>
                                {(unit.isPurchasedFromStore || unit.purchaseSource === 'Beli di Coolpro AC') && (
                                  <span className="text-[9.5px] font-bold text-emerald-800 bg-emerald-100/90 px-2 py-0.5 rounded-full border border-emerald-300 flex items-center space-x-1">
                                    <span>🛒 Beli di Coolpro AC</span>
                                    {unit.purchaseCategory && <span className="opacity-75">({unit.purchaseCategory})</span>}
                                  </span>
                                )}
                              </div>
                              <h5 className="font-bold text-slate-900 text-sm mt-1">
                                {unit.brand} {unit.model ? `— ${unit.model}` : ''}
                              </h5>
                            </div>
                            <span className="text-xs bg-cyan-100 text-cyan-800 px-2.5 py-0.5 rounded-full font-bold border border-cyan-200">
                              {unit.pk || '1 PK'}
                            </span>
                          </div>

                          <div className="text-xs text-slate-600 space-y-1">
                            <p>
                              Lokasi: <b className="text-slate-900">{unit.location || 'Kamar Utama'}</b>{' '}
                              <span className="text-slate-500">({unit.type || 'Split Wall'})</span>
                            </p>
                            {unit.serialNo && (
                              <p className="text-slate-500 font-mono text-[11px]">
                                SN: <span className="text-slate-700">{unit.serialNo}</span>
                              </p>
                            )}
                            {unit.installDate && (
                              <p className="text-slate-500 text-[11px]">
                                Tgl Pasang: <span className="text-slate-800 font-medium">{unit.installDate}</span>
                              </p>
                            )}
                            <div className="flex items-center space-x-2 text-[11px] pt-0.5">
                              <span className={`px-2 py-0.5 rounded font-bold ${
                                unit.warrantyStatus === 'Aktif' 
                                  ? 'bg-emerald-100 text-emerald-800' 
                                  : 'bg-slate-200 text-slate-700'
                              }`}>
                                Garansi: {unit.warrantyStatus || 'Aktif'}
                              </span>
                              {unit.warrantyExpiry && (
                                <span className="text-slate-500 font-medium">s.d {unit.warrantyExpiry}</span>
                              )}
                            </div>
                            {unit.notes && (
                              <p className="text-[11px] text-slate-600 italic bg-white p-2 rounded-lg border border-slate-200 mt-1">
                                Catatan: {unit.notes}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* AC Unit Card Action Footer */}
                        <div className="pt-3 border-t border-slate-200 flex items-center justify-end space-x-2">
                          <button 
                            type="button"
                            onClick={() => handleOpenEditUnit(unit)}
                            className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-bold rounded-xl text-xs flex items-center space-x-1.5 transition-all cursor-pointer shadow-xs"
                            title="Edit Spesifikasi Unit AC"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-cyan-600"/>
                            <span>Edit Unit</span>
                          </button>
                          <button 
                            type="button"
                            onClick={() => setUnitToDelete(unit)}
                            className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold rounded-xl text-xs flex items-center space-x-1.5 transition-all cursor-pointer shadow-xs"
                            title="Hapus Unit AC Ini"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-600"/>
                            <span>Hapus</span>
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-16 text-center space-y-3">
              <Users className="w-12 h-12 text-slate-300 mx-auto"/>
              <p className="text-slate-700 font-bold text-sm">
                Pilih salah satu pelanggan di daftar sebelah kiri untuk melihat profil lengkap dan database unit AC.
              </p>
              <p className="text-xs text-slate-400">
                Atau klik "Tambah Pelanggan Baru" untuk menambahkan data klien baru.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* ======================================================== */}
      {/* 1. MODAL TAMBAH PELANGGAN BARU */}
      {/* ======================================================== */}
      {showAddCustModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveCust} className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center font-bold">
                  <UserPlus className="w-4 h-4" />
                </div>
                <h3 className="font-black text-slate-900 text-lg">Tambah Pelanggan Baru</h3>
              </div>
              <button 
                type="button" 
                onClick={() => setShowAddCustModal(false)} 
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>
            <div className="space-y-3 text-xs max-h-[70vh] overflow-y-auto pr-1">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nama Lengkap Pelanggan *</label>
                <input 
                  type="text" 
                  required 
                  placeholder="Contoh: Ibu Sandra Wijaya / PT Mitra Abadi"
                  value={formCust.name} 
                  onChange={e => setFormCust({...formCust, name: e.target.value})} 
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">No. Telepon / HP *</label>
                  <input 
                    type="text" 
                    required 
                    placeholder="08123456789"
                    value={formCust.phone} 
                    onChange={e => setFormCust({...formCust, phone: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">No. WhatsApp</label>
                  <input 
                    type="text" 
                    placeholder="Sama dengan no HP"
                    value={formCust.whatsapp} 
                    onChange={e => setFormCust({...formCust, whatsapp: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Alamat Lengkap</label>
                <textarea 
                  rows={2} 
                  placeholder="Jl. Thamrin No. 10, RT 02 / RW 05"
                  value={formCust.address} 
                  onChange={e => setFormCust({...formCust, address: e.target.value})} 
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                ></textarea>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Kecamatan</label>
                  <select value={formCust.district} onChange={e => setFormCust({ ...formCust, district: e.target.value })} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    <option value="">Pilih kecamatan</option>
                    {(JAKARTA_DISTRICTS[formCust.city] || []).map(district => <option key={district} value={district}>{district}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Kota / Wilayah</label>
                  <select value={formCust.city} onChange={e => setFormCust({ ...formCust, city: e.target.value, district: '' })} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    {JAKARTA_CITIES.map(city => <option key={city} value={city}>{city}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Link Shareloc Google Maps (URL)</label>
                <input 
                  type="text" 
                  placeholder="https://maps.google.com/?q=..." 
                  value={formCust.mapLink} 
                  onChange={e => setFormCust({...formCust, mapLink: e.target.value})} 
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Catatan Khusus Pelanggan / Patokan Rumah</label>
                <textarea 
                  rows={2} 
                  placeholder="Contoh: Rumah pagar hitam samping masjid, parkir di garasi dalam"
                  value={formCust.notes} 
                  onChange={e => setFormCust({...formCust, notes: e.target.value})} 
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                ></textarea>
              </div>
            </div>
            <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
              <button 
                type="button" 
                onClick={() => setShowAddCustModal(false)} 
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button 
                type="submit" 
                className="px-5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl font-bold text-xs shadow-md cursor-pointer transition-all"
              >
                Simpan Pelanggan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ======================================================== */}
      {/* 2. MODAL EDIT DATA PELANGGAN */}
      {/* ======================================================== */}
      {editingCust && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEditCust} className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-lg">Edit Data Pelanggan</h3>
                  <span className="text-[11px] font-mono text-cyan-700 font-bold">{formEditCust.id}</span>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setEditingCust(null)} 
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>
            <div className="space-y-3 text-xs max-h-[70vh] overflow-y-auto pr-1">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nama Lengkap Pelanggan *</label>
                <input 
                  type="text" 
                  required 
                  value={formEditCust.name} 
                  onChange={e => setFormEditCust({...formEditCust, name: e.target.value})} 
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">No. Telepon / HP *</label>
                  <input 
                    type="text" 
                    required 
                    value={formEditCust.phone} 
                    onChange={e => setFormEditCust({...formEditCust, phone: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">No. WhatsApp</label>
                  <input 
                    type="text" 
                    value={formEditCust.whatsapp} 
                    onChange={e => setFormEditCust({...formEditCust, whatsapp: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Alamat Lengkap</label>
                <textarea 
                  rows={2} 
                  value={formEditCust.address} 
                  onChange={e => setFormEditCust({...formEditCust, address: e.target.value})} 
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                ></textarea>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Kecamatan</label>
                  <select value={formEditCust.district} onChange={e => setFormEditCust({ ...formEditCust, district: e.target.value })} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    <option value="">Pilih kecamatan</option>
                    {(JAKARTA_DISTRICTS[formEditCust.city] || []).map(district => <option key={district} value={district}>{district}</option>)}
                    {!((JAKARTA_DISTRICTS[formEditCust.city] || []).includes(formEditCust.district)) && formEditCust.district && <option value={formEditCust.district}>{formEditCust.district} (data lama)</option>}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Kota / Wilayah</label>
                  <select value={formEditCust.city} onChange={e => setFormEditCust({ ...formEditCust, city: e.target.value })} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    {!JAKARTA_CITIES.includes(formEditCust.city) && formEditCust.city && <option value={formEditCust.city}>{formEditCust.city} (data lama)</option>}
                    {JAKARTA_CITIES.map(city => <option key={city} value={city}>{city}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Link Shareloc Google Maps (URL)</label>
                <input 
                  type="text" 
                  value={formEditCust.mapLink} 
                  onChange={e => setFormEditCust({...formEditCust, mapLink: e.target.value})} 
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Catatan Khusus Pelanggan</label>
                <textarea 
                  rows={2} 
                  value={formEditCust.notes} 
                  onChange={e => setFormEditCust({...formEditCust, notes: e.target.value})} 
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                ></textarea>
              </div>
            </div>
            <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
              <button 
                type="button" 
                onClick={() => setEditingCust(null)} 
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button 
                type="submit" 
                className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-bold text-xs shadow-md cursor-pointer transition-all"
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ======================================================== */}
      {/* 3. MODAL KONFIRMASI HAPUS PELANGGAN */}
      {/* ======================================================== */}
      {custToDelete && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-rose-200">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 border border-rose-200">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base sm:text-lg">Konfirmasi Hapus Pelanggan</h3>
                  <p className="text-xs text-rose-600 font-semibold">Tindakan ini tidak dapat dibatalkan</p>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setCustToDelete(null)} 
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs space-y-2.5">
              <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                <span className="font-mono font-bold text-cyan-700 text-sm">{custToDelete.id}</span>
                <span className="font-bold text-slate-900">{custToDelete.name}</span>
              </div>
              <p className="text-slate-600">Telepon: <b>{custToDelete.phone}</b></p>
              <p className="text-slate-600">Alamat: {custToDelete.address || '-'}, {custToDelete.district || ''}</p>

              {/* Linked units count warning */}
              {(() => {
                const linkedUnits = units.filter((u: any) => u.customerId === custToDelete.id);
                const linkedWos = workOrders.filter((w: any) => w.customerId === custToDelete.id);
                return (
                  <div className="mt-3 p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-900 space-y-1">
                    <p className="font-bold flex items-center space-x-1.5 text-rose-700">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>Data yang Akan Terhapus:</span>
                    </p>
                    <ul className="list-disc list-inside text-[11px] text-rose-800 space-y-0.5 pl-1">
                      <li>Profil CRM & kontak pelanggan <b>{custToDelete.name}</b></li>
                      <li><b>{linkedUnits.length} Unit AC</b> yang terdaftar atas nama pelanggan ini</li>
                      {linkedWos.length > 0 && (
                        <li>{linkedWos.length} riwayat Work Order yang terhubung</li>
                      )}
                    </ul>
                  </div>
                );
              })()}
            </div>

            <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
              <button 
                type="button" 
                onClick={() => setCustToDelete(null)} 
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button 
                type="button" 
                onClick={handleConfirmDeleteCust}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 cursor-pointer transition-all"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus Pelanggan & Unit</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 4. MODAL TAMBAH UNIT AC BARU */}
      {/* ======================================================== */}
      {showAddUnitModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveUnit} className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center font-bold">
                  <Plus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-lg">Tambah Unit AC Baru</h3>
                  <p className="text-[11px] text-slate-500">
                    Untuk Pelanggan: <b className="text-slate-800">{selectedCust?.name}</b> ({selectedCust?.id})
                  </p>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setShowAddUnitModal(false)} 
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>
            <div className="space-y-3 text-xs max-h-[70vh] overflow-y-auto pr-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Merek AC *</label>
                  <select required value={isAddingCustomBrand ? OTHER_AC_BRAND : formUnit.brand} onChange={e => {
                    const isOther = e.target.value === OTHER_AC_BRAND;
                    setIsAddingCustomBrand(isOther);
                    setNewBrandInput('');
                    setFormUnit({ ...formUnit, brand: isOther ? '' : e.target.value });
                  }} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    <option value="">Pilih merek AC</option>
                    {availableAcBrands.map(brand => <option key={brand} value={brand}>{brand}</option>)}
                    <option value={OTHER_AC_BRAND}>+ Lainnya (Input Manual)</option>
                  </select>
                  {isAddingCustomBrand && <input type="text" required value={newBrandInput} onChange={e => setNewBrandInput(e.target.value)} placeholder="Ketik merek AC baru" className="mt-2 w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500" />}
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Model / Tipe Produk</label>
                  <input 
                    type="text" 
                    placeholder="FTM25NV14 / Inverter Flash" 
                    value={formUnit.model} 
                    onChange={e => setFormUnit({...formUnit, model: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Jenis / Kategori AC</label>
                  <select 
                    value={formUnit.type} 
                    onChange={e => setFormUnit({...formUnit, type: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  >
                    <option value="Split Wall">Split Wall</option>
                    <option value="Inverter Standard">Inverter Standard</option>
                    <option value="Cassette">Cassette</option>
                    <option value="Standing Floor">Standing Floor</option>
                    <option value="Ceiling Suspended">Ceiling Suspended</option>
                    <option value="Ducting / Central">Ducting / Central</option>
                    <option value="Portable">Portable</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Kapasitas PK</label>
                  <select 
                    value={formUnit.pk} 
                    onChange={e => setFormUnit({...formUnit, pk: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  >
                    <option value="0.5 PK">0.5 PK (1/2 PK)</option>
                    <option value="0.75 PK">0.75 PK (3/4 PK)</option>
                    <option value="1 PK">1 PK</option>
                    <option value="1.5 PK">1.5 PK</option>
                    <option value="2 PK">2 PK</option>
                    <option value="2.5 PK">2.5 PK</option>
                    <option value="3 PK+">3 PK ke atas</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Lokasi Pemasangan Unit</label>
                  <select value={formUnit.location} onChange={e => setFormUnit({ ...formUnit, location: e.target.value })} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    {['Rumah', 'Apartemen', 'Ruko'].map(location => <option key={location} value={location}>{location}</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Nomor Seri (Serial No.)</label>
                  <input 
                    type="text" 
                    placeholder="DK9982341 (opsional)" 
                    value={formUnit.serialNo} 
                    onChange={e => setFormUnit({...formUnit, serialNo: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Status Garansi Unit</label>
                  <select 
                    value={formUnit.warrantyStatus} 
                    onChange={e => setFormUnit({...formUnit, warrantyStatus: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Habis">Habis</option>
                    <option value="Garansi Toko">Garansi Toko</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Tanggal Berakhir Garansi</label>
                  <input 
                    type="date" 
                    value={formUnit.warrantyExpiry} 
                    onChange={e => setFormUnit({...formUnit, warrantyExpiry: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Catatan Khusus Unit (Pipa/Freon/Kondisi)</label>
                <textarea 
                  rows={2} 
                  placeholder="Contoh: Pipa panjang 8 meter, menggunakan freon R32, outdoor di dak lantai 3"
                  value={formUnit.notes} 
                  onChange={e => setFormUnit({...formUnit, notes: e.target.value})} 
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                ></textarea>
              </div>
            </div>
            <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
              <button 
                type="button" 
                onClick={() => setShowAddUnitModal(false)} 
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button 
                type="submit" 
                className="px-5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl font-bold text-xs shadow-md cursor-pointer transition-all"
              >
                Simpan Unit AC
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ======================================================== */}
      {/* 5. MODAL EDIT DATA UNIT AC */}
      {/* ======================================================== */}
      {editingUnit && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEditUnit} className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center font-bold">
                  <Edit2 className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-lg">Edit Spesifikasi Unit AC</h3>
                  <span className="text-[11px] font-mono text-cyan-700 font-bold">{formEditUnit.id}</span>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setEditingUnit(null)} 
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>
            <div className="space-y-3 text-xs max-h-[70vh] overflow-y-auto pr-1">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Merek AC *</label>
                  <select required value={isAddingCustomBrand ? OTHER_AC_BRAND : formEditUnit.brand} onChange={e => {
                    const isOther = e.target.value === OTHER_AC_BRAND;
                    setIsAddingCustomBrand(isOther);
                    setNewBrandInput('');
                    setFormEditUnit({ ...formEditUnit, brand: isOther ? '' : e.target.value });
                  }} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    <option value="">Pilih merek AC</option>
                    {availableAcBrands.map(brand => <option key={brand} value={brand}>{brand}</option>)}
                    {!availableAcBrands.some(brand => brand === formEditUnit.brand) && formEditUnit.brand && <option value={formEditUnit.brand}>{formEditUnit.brand} (data lama)</option>}
                    <option value={OTHER_AC_BRAND}>+ Lainnya (Input Manual)</option>
                  </select>
                  {isAddingCustomBrand && <input type="text" required value={newBrandInput} onChange={e => setNewBrandInput(e.target.value)} placeholder="Ketik merek AC baru" className="mt-2 w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500" />}
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Model / Tipe Produk</label>
                  <input 
                    type="text" 
                    value={formEditUnit.model} 
                    onChange={e => setFormEditUnit({...formEditUnit, model: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Jenis / Kategori AC</label>
                  <select 
                    value={formEditUnit.type} 
                    onChange={e => setFormEditUnit({...formEditUnit, type: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  >
                    <option value="Split Wall">Split Wall</option>
                    <option value="Inverter Standard">Inverter Standard</option>
                    <option value="Cassette">Cassette</option>
                    <option value="Standing Floor">Standing Floor</option>
                    <option value="Ceiling Suspended">Ceiling Suspended</option>
                    <option value="Ducting / Central">Ducting / Central</option>
                    <option value="Portable">Portable</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Kapasitas PK</label>
                  <select 
                    value={formEditUnit.pk} 
                    onChange={e => setFormEditUnit({...formEditUnit, pk: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  >
                    <option value="0.5 PK">0.5 PK (1/2 PK)</option>
                    <option value="0.75 PK">0.75 PK (3/4 PK)</option>
                    <option value="1 PK">1 PK</option>
                    <option value="1.5 PK">1.5 PK</option>
                    <option value="2 PK">2 PK</option>
                    <option value="2.5 PK">2.5 PK</option>
                    <option value="3 PK+">3 PK ke atas</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Lokasi Pemasangan</label>
                  <select value={formEditUnit.location} onChange={e => setFormEditUnit({ ...formEditUnit, location: e.target.value })} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    {['Rumah', 'Apartemen', 'Ruko'].map(location => <option key={location} value={location}>{location}</option>)}
                    {!['Rumah', 'Apartemen', 'Ruko'].includes(formEditUnit.location) && <option value={formEditUnit.location}>{formEditUnit.location} (data lama)</option>}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Nomor Seri (Serial No.)</label>
                  <input 
                    type="text" 
                    value={formEditUnit.serialNo} 
                    onChange={e => setFormEditUnit({...formEditUnit, serialNo: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Status Garansi</label>
                  <select 
                    value={formEditUnit.warrantyStatus} 
                    onChange={e => setFormEditUnit({...formEditUnit, warrantyStatus: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Habis">Habis</option>
                    <option value="Garansi Toko">Garansi Toko</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Tanggal Berakhir Garansi</label>
                  <input 
                    type="date" 
                    value={formEditUnit.warrantyExpiry} 
                    onChange={e => setFormEditUnit({...formEditUnit, warrantyExpiry: e.target.value})} 
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Catatan Khusus Unit</label>
                <textarea 
                  rows={2} 
                  value={formEditUnit.notes} 
                  onChange={e => setFormEditUnit({...formEditUnit, notes: e.target.value})} 
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                ></textarea>
              </div>
            </div>
            <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
              <button 
                type="button" 
                onClick={() => setEditingUnit(null)} 
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button 
                type="submit" 
                className="px-5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl font-bold text-xs shadow-md cursor-pointer transition-all"
              >
                Simpan Perubahan Unit
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ======================================================== */}
      {/* 6. MODAL KONFIRMASI HAPUS UNIT AC */}
      {/* ======================================================== */}
      {unitToDelete && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-rose-200">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 border border-rose-200">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base sm:text-lg">Konfirmasi Hapus Unit AC</h3>
                  <p className="text-xs text-rose-600 font-semibold">Tindakan ini akan menghapus aset unit dari pelanggan</p>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setUnitToDelete(null)} 
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs space-y-2.5">
              <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                <span className="font-mono font-bold text-cyan-700 text-sm">{unitToDelete.id}</span>
                <span className="font-bold text-slate-900">{unitToDelete.brand} — {unitToDelete.model || 'Standar'}</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-slate-700">
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Kapasitas</span>
                  <span className="font-bold text-slate-900">{unitToDelete.pk || '1 PK'} ({unitToDelete.type || 'Split Wall'})</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Lokasi Pemasangan</span>
                  <span className="font-bold text-slate-900">{unitToDelete.location || 'Kamar Utama'}</span>
                </div>
              </div>
              {unitToDelete.serialNo && (
                <p className="text-slate-600">Nomor Seri: <span className="font-mono">{unitToDelete.serialNo}</span></p>
              )}

              {/* Work Order Association check */}
              {(() => {
                const linkedWos = workOrders.filter((w: any) => 
                  w.unitId === unitToDelete.id || 
                  (w.units && w.units.some((u: any) => u.unitId === unitToDelete.id))
                );
                if (linkedWos.length > 0) {
                  return (
                    <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-[11px]">
                      <b>Catatan:</b> Unit AC ini terhubung dengan <b>{linkedWos.length} Work Order</b> di riwayat servis. Data riwayat servis tetap tersimpan namun unit tidak lagi dapat dipilih untuk WO baru.
                    </div>
                  );
                }
                return null;
              })()}
            </div>

            <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
              <button 
                type="button" 
                onClick={() => setUnitToDelete(null)} 
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button 
                type="button" 
                onClick={handleConfirmDeleteUnit}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 cursor-pointer transition-all"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus Unit AC</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 3. SERVICES VIEW (Master Jasa Layanan with Warranty Duration)
// ==========================================
function ServicesView({ serviceTypes, setServiceTypes, showToast, formatIDR }) {
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [form, setForm] = useState({ name: '', category: 'Cuci', defaultFee: 150000, commissionType: 'fixed', commissionValue: 0, warrantyDays: 30, description: '' });

  const handleOpenAdd = () => {
    setEditItem(null);
    setForm({ name: '', category: 'Cuci', defaultFee: 150000, commissionType: 'fixed', commissionValue: 0, warrantyDays: 30, description: '' });
    setShowModal(true);
  };

  const handleOpenEdit = (srv) => {
    setEditItem(srv);
    setForm({ name: srv.name, category: srv.category, defaultFee: srv.defaultFee, commissionType: srv.commissionType || 'fixed', commissionValue: Number(srv.commissionValue) || 0, warrantyDays: srv.warrantyDays || 30, description: srv.description });
    setShowModal(true);
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (!form.name || !form.defaultFee) {
      showToast('Nama layanan dan tarif wajib diisi!', 'error');
      return;
    }
    if (editItem) {
      setServiceTypes(serviceTypes.map(s => s.id === editItem.id ? { ...s, ...form, defaultFee: Number(form.defaultFee), commissionValue: Number(form.commissionValue), warrantyDays: Number(form.warrantyDays) } : s));
      showToast('Layanan berhasil diperbarui!');
    } else {
      const newSrv = {
        id: generateNextSequentialId(serviceTypes, 'SRV', 2),
        ...form,
        defaultFee: Number(form.defaultFee),
        commissionValue: Number(form.commissionValue),
        warrantyDays: Number(form.warrantyDays)
      };
      setServiceTypes([...serviceTypes, newSrv]);
      showToast('Layanan baru berhasil ditambahkan!');
    }
    setShowModal(false);
  };

  const handleDelete = (id) => {
    setServiceTypes(serviceTypes.filter(s => s.id !== id));
    showToast('Layanan berhasil dihapus.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Master Jasa Layanan HVAC & Durasi Garansi</h2>
          <p className="text-xs text-slate-500">Kelola daftar layanan servis, kategori, tarif standar, dan durasi garansi manual.</p>
        </div>
        <button onClick={handleOpenAdd} className="bg-cyan-600 hover:bg-cyan-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-md flex items-center space-x-2">
          <Plus className="w-4 h-4"/>
          <span>Tambah Layanan Baru</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {serviceTypes.map(srv => (
          <div key={srv.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 relative">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[10px] font-mono font-bold text-cyan-700 bg-cyan-50 px-2 py-0.5 rounded">{srv.id}</span>
                <h3 className="font-bold text-slate-900 text-base mt-1">{srv.name}</h3>
              </div>
              <span className="text-xs bg-slate-100 text-slate-800 px-2.5 py-1 rounded-full font-bold">{srv.category}</span>
            </div>
            <p className="text-xs text-slate-600">{srv.description || 'Tidak ada deskripsi.'}</p>
            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex justify-between items-center text-xs">
              <span className="text-slate-500">Durasi Garansi:</span>
              <span className="font-bold text-cyan-700">{srv.warrantyDays || 30} Hari</span>
            </div>
            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <div>
                <p className="text-[10px] uppercase font-bold text-slate-400">Tarif Standar</p>
                <p className="text-base font-black text-emerald-600">{formatIDR(srv.defaultFee)}</p>
              </div>
              <div className="flex space-x-2">
                <button onClick={() => handleOpenEdit(srv)} className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl"><Edit2 className="w-3.5 h-3.5"/></button>
                <button onClick={() => handleDelete(srv.id)} className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl"><Trash2 className="w-3.5 h-3.5"/></button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <h3 className="font-black text-slate-900 text-lg">{editItem ? 'Edit Jasa Layanan' : 'Tambah Jasa Layanan'}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600"><XCircle className="w-6 h-6"/></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nama Layanan *</label>
                <input type="text" required value={form.name} onChange={e => setForm({...form, name: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"/>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Kategori</label>
                  <select value={form.category} onChange={e => setForm({...form, category: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    <option value="Cuci">Cuci</option>
                    <option value="Repair">Repair / Perbaikan</option>
                    <option value="Instalasi">Instalasi</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Tarif Standar (IDR) *</label>
                  <input type="number" required value={form.defaultFee} onChange={e => setForm({...form, defaultFee: Number(e.target.value)})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"/>
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Durasi Garansi Manual (Hari) *</label>
                <input type="number" required placeholder="Contoh: 30 atau 90 hari" value={form.warrantyDays} onChange={e => setForm({...form, warrantyDays: Number(e.target.value)})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"/>
                <p className="text-[10px] text-slate-400 mt-1">Masukkan jumlah hari masa garansi pengerjaan berlaku secara otomatis setelah servis selesai.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Tipe Komisi</label>
                  <select value={form.commissionType} onChange={e => setForm({...form, commissionType: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    <option value="fixed">Nominal Rp</option>
                    <option value="percent">Persentase %</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Nilai Komisi</label>
                  <input type="number" min="0" step="any" value={form.commissionValue} onChange={e => setForm({...form, commissionValue: Number(e.target.value)})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"/>
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Deskripsi Layanan</label>
                <textarea rows={2} value={form.description} onChange={e => setForm({...form, description: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"></textarea>
              </div>
            </div>
            <div className="pt-2 flex justify-end space-x-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-5 py-2 bg-cyan-600 text-white rounded-xl font-bold text-xs shadow-md">Simpan</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 3.5. MASTER DATA DISKON VIEW (Tambah, Edit, Hapus, & Simulasi Diskon)
// ==========================================
function DiscountsView({ discounts = [], setDiscounts, showToast, formatIDR }: any) {
  const [filterTab, setFilterTab] = useState<'all' | 'active' | 'percentage' | 'nominal'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState<any>(null);
  const [discountToDelete, setDiscountToDelete] = useState<any>(null);

  // Form State for Add / Edit
  const [form, setForm] = useState({
    code: '',
    name: '',
    type: 'percentage' as 'percentage' | 'nominal',
    value: 10,
    minSpend: 150000,
    maxDiscount: 50000,
    description: '',
    active: true
  });

  // Simulator test amount
  const [simAmount, setSimAmount] = useState<number>(200000);

  const calculateDiscount = (disc: any, subtotal: number) => {
    if (!disc || !disc.active) return 0;
    if (disc.minSpend > 0 && subtotal < disc.minSpend) return 0;
    let cut = 0;
    if (disc.type === 'percentage') {
      cut = Math.round(subtotal * (Number(disc.value) / 100));
      if (disc.maxDiscount && disc.maxDiscount > 0) {
        cut = Math.min(cut, disc.maxDiscount);
      }
    } else {
      cut = Number(disc.value) || 0;
    }
    return Math.min(cut, subtotal);
  };

  const handleOpenAdd = () => {
    setEditItem(null);
    setForm({
      code: '',
      name: '',
      type: 'percentage',
      value: 10,
      minSpend: 100000,
      maxDiscount: 50000,
      description: '',
      active: true
    });
    setShowModal(true);
  };

  const handleOpenEdit = (item: any) => {
    setEditItem(item);
    setForm({
      code: item.code || '',
      name: item.name || '',
      type: item.type || 'percentage',
      value: item.value || 0,
      minSpend: item.minSpend || 0,
      maxDiscount: item.maxDiscount || 0,
      description: item.description || '',
      active: item.active !== false
    });
    setShowModal(true);
  };

  const handleToggleStatus = (id: string) => {
    const updated = discounts.map((d: any) => {
      if (d.id === id) {
        const nextActive = !d.active;
        showToast(`Diskon ${d.code} sekarang ${nextActive ? 'AKTIF' : 'NONAKTIF'}.`);
        return { ...d, active: nextActive };
      }
      return d;
    });
    setDiscounts(updated);
    try {
    } catch (e) {
      console.warn(e);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = form.code.trim().toUpperCase().replace(/\s+/g, '-');
    if (!cleanCode) {
      showToast('Kode promo tidak boleh kosong!', 'error');
      return;
    }
    if (!form.name.trim()) {
      showToast('Nama diskon tidak boleh kosong!', 'error');
      return;
    }
    if (form.value <= 0) {
      showToast('Nilai diskon harus lebih dari 0!', 'error');
      return;
    }
    if (form.type === 'percentage' && form.value > 100) {
      showToast('Persentase diskon tidak boleh melebihi 100%!', 'error');
      return;
    }

    // Check duplicate code
    const isDuplicate = discounts.some((d: any) => d.code.toUpperCase() === cleanCode && (!editItem || d.id !== editItem.id));
    if (isDuplicate) {
      showToast(`Kode diskon "${cleanCode}" sudah digunakan! Gunakan kode lain.`, 'error');
      return;
    }

    let updated: any[];
    if (editItem) {
      updated = discounts.map((d: any) => {
        if (d.id === editItem.id) {
          return {
            ...d,
            ...form,
            code: cleanCode,
            value: Number(form.value),
            minSpend: Number(form.minSpend || 0),
            maxDiscount: form.type === 'percentage' ? Number(form.maxDiscount || 0) : 0
          };
        }
        return d;
      });
      showToast(`Diskon "${cleanCode}" berhasil diperbarui!`);
    } else {
      const newDisc = {
        id: generateUniqueTimestampId(discounts, 'DISC', 6),
        ...form,
        code: cleanCode,
        value: Number(form.value),
        minSpend: Number(form.minSpend || 0),
        maxDiscount: form.type === 'percentage' ? Number(form.maxDiscount || 0) : 0,
        createdAt: new Date().toISOString().split('T')[0]
      };
      updated = [newDisc, ...discounts];
      showToast(`Diskon "${cleanCode}" berhasil ditambahkan ke Master Data!`);
    }

    setDiscounts(updated);
    try {
    } catch (e) {
      console.warn(e);
    }
    setShowModal(false);
  };

  const handleConfirmDelete = () => {
    if (!discountToDelete) return;
    const updated = discounts.filter((d: any) => d.id !== discountToDelete.id);
    setDiscounts(updated);
    try {
    } catch (e) {
      console.warn(e);
    }
    showToast(`Diskon "${discountToDelete.code}" berhasil dihapus.`);
    setDiscountToDelete(null);
  };

  const handleCopyCode = (code: string) => {
    try {
      navigator.clipboard.writeText(code);
      showToast(`Kode promo "${code}" berhasil disalin!`);
    } catch {
      showToast(`Kode promo: ${code}`);
    }
  };

  // Filtered items
  const filteredDiscounts = discounts.filter((d: any) => {
    const matchesSearch =
      (d.code && d.code.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (d.name && d.name.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (d.description && d.description.toLowerCase().includes(searchQuery.toLowerCase()));

    if (!matchesSearch) return false;
    if (filterTab === 'active') return d.active;
    if (filterTab === 'percentage') return d.type === 'percentage';
    if (filterTab === 'nominal') return d.type === 'nominal';
    return true;
  });

  const totalCount = discounts.length;
  const activeCount = discounts.filter((d: any) => d.active).length;
  const percentageCount = discounts.filter((d: any) => d.type === 'percentage').length;
  const nominalCount = discounts.filter((d: any) => d.type === 'nominal').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="p-2 bg-cyan-100 text-cyan-800 rounded-xl">
              <Tag className="w-5 h-5" />
            </span>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">Master Data Diskon & Promo</h1>
          </div>
          <p className="text-slate-500 text-xs sm:text-sm mt-1">
            Kelola kode promo, potongan harga persentase / nominal, syarat belanja, dan otomatisasi di Work Order.
          </p>
        </div>
        <button
          onClick={handleOpenAdd}
          className="flex items-center justify-center space-x-2 px-4 py-2.5 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl text-xs sm:text-sm font-bold shadow-md shadow-cyan-600/20 transition-all cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Diskon Baru</span>
        </button>
      </div>

      {/* Metrics Stat Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Kupon Diskon</p>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-black text-slate-900">{totalCount}</span>
            <span className="text-xs text-slate-500 font-semibold">Master Data</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <p className="text-xs font-bold text-emerald-600 uppercase tracking-wider">Diskon Aktif</p>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-black text-emerald-700">{activeCount}</span>
            <span className="text-xs text-emerald-600 font-semibold">Siap Digunakan</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <p className="text-xs font-bold text-cyan-600 uppercase tracking-wider">Tipe Persentase (%)</p>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-black text-cyan-700">{percentageCount}</span>
            <span className="text-xs text-cyan-600 font-semibold">Kupon %</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <p className="text-xs font-bold text-amber-600 uppercase tracking-wider">Tipe Nominal (Rp)</p>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-2xl font-black text-amber-700">{nominalCount}</span>
            <span className="text-xs text-amber-600 font-semibold">Potongan Tetap</span>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center space-x-1 overflow-x-auto pb-1 md:pb-0">
          <button
            onClick={() => setFilterTab('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${filterTab === 'all' ? 'bg-cyan-600 text-white shadow-xs' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}`}
          >
            Semua ({totalCount})
          </button>
          <button
            onClick={() => setFilterTab('active')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${filterTab === 'active' ? 'bg-emerald-600 text-white shadow-xs' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}`}
          >
            Aktif ({activeCount})
          </button>
          <button
            onClick={() => setFilterTab('percentage')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${filterTab === 'percentage' ? 'bg-cyan-600 text-white shadow-xs' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}`}
          >
            Persentase % ({percentageCount})
          </button>
          <button
            onClick={() => setFilterTab('nominal')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${filterTab === 'nominal' ? 'bg-amber-600 text-white shadow-xs' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}`}
          >
            Nominal Rp ({nominalCount})
          </button>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Cari kode promo atau nama..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 pl-9 pr-4 py-2 rounded-xl text-xs font-medium focus:outline-none focus:border-cyan-500"
          />
        </div>
      </div>

      {/* Discounts Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredDiscounts.map((item: any) => {
          const isPercent = item.type === 'percentage';
          return (
            <div
              key={item.id}
              className={`bg-white rounded-2xl border p-5 space-y-4 shadow-xs relative transition-all ${item.active ? 'border-slate-200 hover:border-cyan-300' : 'border-slate-200/60 opacity-75 bg-slate-50/50'}`}
            >
              {/* Card Header */}
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <span className="inline-flex items-center space-x-1.5 font-mono font-black text-sm bg-cyan-50 border border-cyan-200 text-cyan-800 px-2.5 py-1 rounded-xl">
                      <Tag className="w-3.5 h-3.5 text-cyan-600" />
                      <span>{item.code}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(item.code)}
                      className="p-1 text-slate-400 hover:text-cyan-700 hover:bg-cyan-50 rounded-lg transition-all cursor-pointer"
                      title="Salin Kode Promo"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <h3 className="font-bold text-slate-900 text-base leading-snug">{item.name}</h3>
                </div>

                {/* Active Toggle Switch */}
                <button
                  type="button"
                  onClick={() => handleToggleStatus(item.id)}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border cursor-pointer transition-all shrink-0 ${item.active ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100' : 'bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200'}`}
                  title="Klik untuk mengubah status aktif/nonaktif"
                >
                  {item.active ? '● Aktif' : '○ Nonaktif'}
                </button>
              </div>

              {/* Description */}
              <p className="text-xs text-slate-600 min-h-[32px] line-clamp-2">
                {item.description || 'Tidak ada catatan tambahan untuk kupon ini.'}
              </p>

              {/* Detail Badges & Stats */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Besar Potongan</span>
                  <div className="font-black text-emerald-600 text-base mt-0.5">
                    {isPercent ? `${item.value}%` : formatIDR(item.value)}
                  </div>
                  {isPercent && item.maxDiscount > 0 && (
                    <span className="text-[10px] text-slate-500 block">Maks. {formatIDR(item.maxDiscount)}</span>
                  )}
                </div>

                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Syarat Belanja</span>
                  <div className="font-bold text-slate-800 text-xs mt-1">
                    {item.minSpend > 0 ? `Min. ${formatIDR(item.minSpend)}` : 'Tanpa Minimum'}
                  </div>
                  <span className="text-[10px] text-cyan-600 font-medium block">
                    {isPercent ? 'Diskon Persen' : 'Diskon Nominal'}
                  </span>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-[10px] text-slate-400 font-mono">ID: {item.id}</span>
                <div className="flex space-x-1.5">
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(item)}
                    className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-all cursor-pointer"
                    title="Edit Diskon"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscountToDelete(item)}
                    className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl transition-all cursor-pointer"
                    title="Hapus Diskon"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {filteredDiscounts.length === 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 space-y-3">
          <Tag className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="font-bold text-slate-700 text-base">Tidak ada kupon diskon ditemukan</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {searchQuery ? `Tidak ada hasil pencarian untuk "${searchQuery}".` : 'Belum ada data diskon yang terdaftar.'}
          </p>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="px-4 py-2 bg-cyan-600 text-white rounded-xl font-bold text-xs shadow-sm hover:bg-cyan-700 cursor-pointer"
          >
            Tambah Diskon Baru Sekarang
          </button>
        </div>
      )}

      {/* Add / Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center">
                  <Tag className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base sm:text-lg">
                    {editItem ? 'Edit Master Data Diskon' : 'Tambah Kupon Diskon Baru'}
                  </h3>
                  <p className="text-xs text-slate-500">Kupon ini dapat dipilih saat membuat Work Order baru.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Kode Promo / Kupon *</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: HEMAT10"
                    value={form.code}
                    onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono font-bold tracking-wider uppercase focus:outline-none focus:border-cyan-500"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Otomatis huruf besar tanpa spasi.</p>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Tipe Diskon *</label>
                  <select
                    value={form.type}
                    onChange={e => setForm({ ...form, type: e.target.value as any })}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  >
                    <option value="percentage">Persentase (%)</option>
                    <option value="nominal">Nominal Rupiah Tetap (IDR)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Nama Diskon / Program Promo *</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Diskon Pelanggan Setia 10%"
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    {form.type === 'percentage' ? 'Besar Persen (%) *' : 'Nominal Potongan (IDR) *'}
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      required
                      min="1"
                      max={form.type === 'percentage' ? 100 : undefined}
                      value={form.value}
                      onChange={e => setForm({ ...form, value: Number(e.target.value) })}
                      className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-bold text-slate-900 focus:outline-none focus:border-cyan-500"
                    />
                    <span className="absolute right-3 top-2.5 font-bold text-slate-400">
                      {form.type === 'percentage' ? '%' : 'IDR'}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Minimal Transaksi (IDR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="0 jika tanpa minimum"
                    value={form.minSpend}
                    onChange={e => setForm({ ...form, minSpend: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Syarat total belanja agar diskon berlaku.</p>
                </div>
              </div>

              {form.type === 'percentage' && (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Maksimal Nominal Diskon (IDR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Contoh: 50000 (0 jika tanpa batas)"
                    value={form.maxDiscount}
                    onChange={e => setForm({ ...form, maxDiscount: Number(e.target.value) })}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Batas plafon pemotongan maksimal untuk tipe persentase.</p>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1">Keterangan / Syarat Promo</label>
                <textarea
                  rows={2}
                  placeholder="Keterangan singkat mengenai promo ini..."
                  value={form.description}
                  onChange={e => setForm({ ...form, description: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex items-center space-x-2 pt-1">
                <input
                  type="checkbox"
                  id="disc-active"
                  checked={form.active}
                  onChange={e => setForm({ ...form, active: e.target.checked })}
                  className="w-4 h-4 text-cyan-600 rounded border-slate-300 focus:ring-cyan-500 cursor-pointer"
                />
                <label htmlFor="disc-active" className="font-bold text-slate-700 cursor-pointer">
                  Kupon ini aktif dan dapat langsung dipilih saat membuat Work Order baru
                </label>
              </div>

              {/* Live Simulation Box */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 text-xs flex items-center space-x-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-cyan-600" />
                    <span>Simulasi Penerapan Diskon</span>
                  </span>
                  <div className="flex items-center space-x-1">
                    <span className="text-[11px] text-slate-500">Test Belanja:</span>
                    <input
                      type="number"
                      value={simAmount}
                      onChange={e => setSimAmount(Number(e.target.value))}
                      className="w-24 bg-white border border-slate-300 px-2 py-0.5 rounded text-[11px] font-bold text-right"
                    />
                  </div>
                </div>

                {(() => {
                  const cut = calculateDiscount({ ...form, active: true }, simAmount);
                  const isEligible = form.minSpend <= 0 || simAmount >= form.minSpend;
                  const finalPay = Math.max(0, simAmount - cut);
                  return (
                    <div className="text-[11px] space-y-1 pt-1 border-t border-slate-200">
                      {!isEligible ? (
                        <p className="text-amber-600 font-semibold">
                          ⚠️ Belanja {formatIDR(simAmount)} belum memenuhi minimal {formatIDR(form.minSpend)}. Diskon: Rp 0.
                        </p>
                      ) : (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-600">
                            Subtotal {formatIDR(simAmount)} - Diskon{' '}
                            <span className="text-emerald-600 font-bold">(-{formatIDR(cut)})</span>:
                          </span>
                          <span className="font-black text-cyan-700 text-xs">
                            Bayar: {formatIDR(finalPay)}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl font-bold text-xs shadow-md cursor-pointer"
              >
                Simpan Diskon
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {discountToDelete && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-rose-200">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 border border-rose-200">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base">Hapus Kupon Diskon</h3>
                  <p className="text-xs text-rose-600 font-semibold">Tindakan ini tidak dapat dibatalkan</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDiscountToDelete(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs space-y-2">
              <div className="flex justify-between items-center">
                <span className="font-mono font-bold text-cyan-700 text-sm">{discountToDelete.code}</span>
                <span className="font-black text-emerald-600">
                  {discountToDelete.type === 'percentage' ? `${discountToDelete.value}%` : formatIDR(discountToDelete.value)}
                </span>
              </div>
              <p className="font-bold text-slate-800">{discountToDelete.name}</p>
              <p className="text-slate-500 text-[11px]">{discountToDelete.description}</p>
            </div>

            <p className="text-xs text-slate-600">
              Apakah Anda yakin ingin menghapus diskon <strong>{discountToDelete.code}</strong> dari Master Data?
            </p>

            <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDiscountToDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow-md cursor-pointer"
              >
                Ya, Hapus Diskon
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 4. REMINDERS VIEW (Pengingat Cuci 3 Bulan Dari Selesai Cuci Terakhir)
// ==========================================
function RemindersView({ units, customers, workOrders, whatsappTemplates, showToast, todayStr, systemDateInfo, setActiveTab }: any) {
  const currentToday = todayStr || '2026-10-25';
  const [showWaModal, setShowWaModal] = useState(false);
  const [activeItemForWa, setActiveItemForWa] = useState<any>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState(whatsappTemplates[1]?.id || whatsappTemplates[0]?.id || '');
  const [filterTab, setFilterTab] = useState<'all' | 'overdue' | 'soon' | 'safe'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Helper: check if a work order is a wash/cleaning or periodic maintenance job
  const isWashJob = (wo: any) => {
    if (!wo) return false;
    const types = Array.isArray(wo.jobTypes) ? wo.jobTypes : [wo.jobType || ''];
    const text = (types.join(' ') + ' ' + (wo.action || '') + ' ' + (wo.complaint || '') + ' ' + (wo.diagnosis || '')).toLowerCase();
    return text.includes('cuci') || text.includes('clean') || text.includes('perawatan') || text.includes('maintenance');
  };

  const unitsWithReminder = units.map((unit: any) => {
    // 1. Find all COMPLETED wash work orders specifically for this unit
    const completedWashWos = workOrders
      .filter((w: any) => w.unitId === unit.id && w.status === 'Selesai' && isWashJob(w))
      .sort((a: any, b: any) => new Date(b.scheduleDate).getTime() - new Date(a.scheduleDate).getTime());

    const lastWashWo = completedWashWos[0];
    let lastWashDate = '';
    let lastWashSource = '';
    let lastWashWoId = '';

    if (lastWashWo) {
      lastWashDate = lastWashWo.scheduleDate;
      const jobLabel = Array.isArray(lastWashWo.jobTypes) && lastWashWo.jobTypes.length > 0 
        ? lastWashWo.jobTypes.join(', ') 
        : (lastWashWo.jobType || 'Cuci AC');
      lastWashSource = `WO Selesai: ${lastWashWo.id} (${jobLabel})`;
      lastWashWoId = lastWashWo.id;
    } else if (unit.lastWashDate) {
      lastWashDate = unit.lastWashDate;
      lastWashSource = 'Data Cuci Awal Unit';
    } else if (unit.installDate) {
      lastWashDate = unit.installDate;
      lastWashSource = `Pemasangan Baru Unit (${unit.installDate})`;
    } else {
      lastWashDate = currentToday;
      lastWashSource = 'Belum Ada Riwayat Cuci';
    }

    // 2. Compute Due Date = Exactly +3 Months from Last Wash Date
    const [y, m, d] = lastWashDate.split('-').map(Number);
    const dueDateObj = new Date(y, (m - 1) + 3, d);
    const dueYear = dueDateObj.getFullYear();
    const dueMonth = String(dueDateObj.getMonth() + 1).padStart(2, '0');
    const dueDay = String(dueDateObj.getDate()).padStart(2, '0');
    const dueDateStr = `${dueYear}-${dueMonth}-${dueDay}`;

    // 3. Diff in days compared to System Today
    const todayParts = currentToday.split('-').map(Number);
    const todayObj = new Date(todayParts[0], todayParts[1] - 1, todayParts[2]);
    const diffDays = Math.round((dueDateObj.getTime() - todayObj.getTime()) / (1000 * 60 * 60 * 24));

    let statusBadge = 'Aman';
    let badgeColor = 'bg-emerald-100 text-emerald-800 border-emerald-300';
    let urgencyLevel: 'overdue' | 'today' | 'soon' | 'safe' = 'safe';

    if (diffDays < 0) {
      statusBadge = `Lewat Jadwal (${Math.abs(diffDays)} Hari Lalu)`;
      badgeColor = 'bg-rose-100 text-rose-800 border-rose-300 font-bold';
      urgencyLevel = 'overdue';
    } else if (diffDays === 0) {
      statusBadge = 'Jatuh Tempo Hari Ini!';
      badgeColor = 'bg-amber-100 text-amber-900 border-amber-400 font-black animate-pulse';
      urgencyLevel = 'today';
    } else if (diffDays <= 7) {
      statusBadge = `Mendesak (${diffDays} hari lagi)`;
      badgeColor = 'bg-amber-100 text-amber-800 border-amber-300 font-bold';
      urgencyLevel = 'soon';
    } else if (diffDays <= 14) {
      statusBadge = `Jatuh tempo dlm ${diffDays} hari`;
      badgeColor = 'bg-yellow-100 text-yellow-800 border-yellow-300 font-semibold';
      urgencyLevel = 'soon';
    } else {
      statusBadge = `Aman (${diffDays} hari lagi)`;
      badgeColor = 'bg-emerald-100 text-emerald-800 border-emerald-300';
      urgencyLevel = 'safe';
    }

    return {
      unit,
      customer: customers.find((c: any) => c.id === unit.customerId),
      lastWashDate,
      lastWashSource,
      lastWashWoId,
      dueDate: dueDateStr,
      diffDays,
      statusBadge,
      badgeColor,
      urgencyLevel
    };
  });

  // Counters
  const overdueCount = unitsWithReminder.filter(u => u.urgencyLevel === 'overdue').length;
  const soonCount = unitsWithReminder.filter(u => u.urgencyLevel === 'soon' || u.urgencyLevel === 'today').length;
  const safeCount = unitsWithReminder.filter(u => u.urgencyLevel === 'safe').length;

  // Filtered List
  const filteredUnits = unitsWithReminder.filter(item => {
    if (filterTab === 'overdue' && item.urgencyLevel !== 'overdue') return false;
    if (filterTab === 'soon' && item.urgencyLevel !== 'soon' && item.urgencyLevel !== 'today') return false;
    if (filterTab === 'safe' && item.urgencyLevel !== 'safe') return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchCust = item.customer?.name?.toLowerCase().includes(q) || item.customer?.phone?.includes(q);
      const matchBrand = item.unit.brand?.toLowerCase().includes(q) || item.unit.model?.toLowerCase().includes(q);
      const matchLoc = item.unit.location?.toLowerCase().includes(q);
      return matchCust || matchBrand || matchLoc;
    }
    return true;
  });

  const openWaReminderModal = (item: any) => {
    setActiveItemForWa(item);
    setSelectedTemplateId(whatsappTemplates.find((t: any) => t.id === 'TMP-02')?.id || whatsappTemplates[0]?.id || '');
    setShowWaModal(true);
  };

  const sendReminderWa = () => {
    if (!activeItemForWa) return;
    const { unit, customer } = activeItemForWa;
    const tmp = whatsappTemplates.find((t: any) => t.id === selectedTemplateId);
    if (!customer || !tmp) return;

    let message = tmp.content
      .replace(/\[NAMA_PELANGGAN\]/g, customer.name || '')
      .replace(/\[JENIS_JASA\]/g, 'Cuci Berkala 3 Bulan')
      .replace(/\[MEREK_UNIT\]/g, `${unit.brand} (${unit.model})` || '')
      .replace(/\[LOKASI_UNIT\]/g, unit.location || '')
      .replace(/\[TANGGAL\]/g, activeItemForWa.dueDate || '')
      .replace(/\[ALAMAT_PELANGGAN\]/g, customer.address || '');

    const phoneNum = formatWhatsAppNumber(customer.whatsapp || customer.phone);
    const waUrl = `https://wa.me/${phoneNum}?text=${encodeURIComponent(message)}`;
    window.open(waUrl, '_blank');
    setShowWaModal(false);
    showToast(`Membuka WhatsApp untuk mengirim pengingat cuci ke ${customer.name}...`);
  };

  return (
    <div className="space-y-6">
      {/* Header View */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-slate-900 to-slate-800 text-white p-6 rounded-2xl shadow-lg">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-[10px] uppercase tracking-widest text-cyan-400 font-bold bg-cyan-950/60 border border-cyan-800/80 px-2.5 py-0.5 rounded-full">
              Siklus Perawatan Rutin 3 Bulan
            </span>
          </div>
          <h2 className="text-2xl font-black mt-1">Pengingat Jadwal Cuci AC (3 Bulan)</h2>
          <p className="text-slate-300 text-xs mt-1">
            Jadwal jatuh tempo dihitung otomatis <b>+3 bulan ke depan</b> sejak tanggal cuci terakhir (dari Work Order 'Cuci AC / Perawatan' selesai atau tanggal instalasi unit).
          </p>
        </div>
        <div className="flex items-center space-x-2 bg-slate-800/90 border border-slate-700 p-3 rounded-xl text-xs">
          <Clock className="w-4 h-4 text-cyan-400 shrink-0" />
          <div>
            <p className="text-[10px] text-slate-400 uppercase font-bold">Acuan Tanggal Sistem Saat Ini:</p>
            <p className="font-bold text-white text-xs">{systemDateInfo?.fullDateLabel || currentToday}</p>
          </div>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div 
          onClick={() => setFilterTab('all')}
          className={`p-4 rounded-2xl border shadow-sm cursor-pointer transition-all ${
            filterTab === 'all' ? 'bg-cyan-50 border-cyan-500 ring-2 ring-cyan-500/20' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-[11px] font-bold text-slate-400 uppercase">Total Unit AC</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{unitsWithReminder.length}</p>
          <p className="text-[10px] text-slate-500 mt-0.5 font-semibold">Semua unit terdaftar</p>
        </div>

        <div 
          onClick={() => setFilterTab('overdue')}
          className={`p-4 rounded-2xl border shadow-sm cursor-pointer transition-all ${
            filterTab === 'overdue' ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-500/20' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex justify-between items-start">
            <p className="text-[11px] font-bold text-rose-500 uppercase">Lewat Jadwal (&gt; 3 Bln)</p>
            {overdueCount > 0 && <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>}
          </div>
          <p className="text-2xl font-black text-rose-600 mt-1">{overdueCount}</p>
          <p className="text-[10px] text-rose-700 font-semibold mt-0.5">Harus segera dicuci</p>
        </div>

        <div 
          onClick={() => setFilterTab('soon')}
          className={`p-4 rounded-2xl border shadow-sm cursor-pointer transition-all ${
            filterTab === 'soon' ? 'bg-amber-50 border-amber-500 ring-2 ring-amber-500/20' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-[11px] font-bold text-amber-500 uppercase">Jatuh Tempo dlm 14 Hari</p>
          <p className="text-2xl font-black text-amber-600 mt-1">{soonCount}</p>
          <p className="text-[10px] text-amber-700 font-semibold mt-0.5">Kirim pengingat WA</p>
        </div>

        <div 
          onClick={() => setFilterTab('safe')}
          className={`p-4 rounded-2xl border shadow-sm cursor-pointer transition-all ${
            filterTab === 'safe' ? 'bg-emerald-50 border-emerald-500 ring-2 ring-emerald-500/20' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-[11px] font-bold text-emerald-600 uppercase">Jadwal Aman</p>
          <p className="text-2xl font-black text-emerald-600 mt-1">{safeCount}</p>
          <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">Masih &gt; 14 hari lagi</p>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 sm:pb-0">
          <button
            onClick={() => setFilterTab('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              filterTab === 'all' ? 'bg-slate-900 text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Semua Unit ({unitsWithReminder.length})
          </button>
          <button
            onClick={() => setFilterTab('overdue')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              filterTab === 'overdue' ? 'bg-rose-600 text-white shadow-sm' : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
            }`}
          >
            Lewat Jadwal ({overdueCount})
          </button>
          <button
            onClick={() => setFilterTab('soon')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              filterTab === 'soon' ? 'bg-amber-500 text-slate-950 shadow-sm' : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
            }`}
          >
            Mendekati / Hari Ini ({soonCount})
          </button>
          <button
            onClick={() => setFilterTab('safe')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              filterTab === 'safe' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            Aman ({safeCount})
          </button>
        </div>

        <div className="relative min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Cari pelanggan / merek AC..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 pl-9 pr-3 py-1.5 rounded-xl text-xs font-medium focus:outline-none focus:border-cyan-500"
          />
        </div>
      </div>

      {/* Reminders Table */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-400 uppercase font-semibold">
              <th className="pb-3">Unit AC</th>
              <th className="pb-3">Pelanggan & Kontak</th>
              <th className="pb-3">Lokasi / PK</th>
              <th className="pb-3">Selesai Cuci Terakhir</th>
              <th className="pb-3">Jatuh Tempo (+3 Bulan)</th>
              <th className="pb-3">Status Pengingat</th>
              <th className="pb-3 text-right">Aksi WhatsApp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredUnits.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400">
                  Tidak ada unit AC yang sesuai dengan kriteria filter saat ini.
                </td>
              </tr>
            ) : (
              filteredUnits.map((item, idx) => {
                const { unit, customer, lastWashDate, lastWashSource, dueDate, statusBadge, badgeColor } = item;
                return (
                  <tr key={unit.id || idx} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3.5">
                      <p className="font-bold text-slate-900">{unit.brand} ({unit.model})</p>
                      <p className="text-[10px] text-slate-400 font-mono">SN: {unit.serialNo || '-'}</p>
                    </td>
                    <td className="py-3.5">
                      <p className="font-bold text-slate-800">{customer?.name || '-'}</p>
                      <p className="text-slate-500 text-[11px] font-mono">{customer?.phone || customer?.whatsapp || '-'}</p>
                    </td>
                    <td className="py-3.5 text-slate-600">
                      <span className="font-semibold text-slate-800">{unit.location}</span>
                      <span className="text-[11px] text-slate-400 block">{unit.pk} • {unit.type}</span>
                    </td>
                    <td className="py-3.5">
                      <div className="font-mono font-bold text-slate-800">{lastWashDate}</div>
                      <div className="text-[10px] text-slate-500 truncate max-w-[180px]" title={lastWashSource}>
                        {lastWashSource}
                      </div>
                    </td>
                    <td className="py-3.5">
                      <div className="font-mono font-black text-cyan-700 text-sm">{dueDate}</div>
                      <div className="text-[10px] text-slate-400 font-semibold">+3 Bulan Otomatis</div>
                    </td>
                    <td className="py-3.5">
                      <span className={`inline-block px-2.5 py-1 rounded-full text-[10px] border ${badgeColor}`}>
                        {statusBadge}
                      </span>
                    </td>
                    <td className="py-3.5 text-right">
                      <button 
                        onClick={() => openWaReminderModal(item)} 
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-sm inline-flex items-center space-x-1.5 transition-all cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5"/>
                        <span>Kirim WA</span>
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showWaModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-black text-slate-900 text-lg">Kirim Pengingat Cuci 3 Bulan</h3>
                <p className="text-xs text-slate-500">Pemberitahuan ramah via WhatsApp ke pelanggan resmi.</p>
              </div>
              <button type="button" onClick={() => setShowWaModal(false)} className="text-slate-400 hover:text-slate-600"><XCircle className="w-6 h-6"/></button>
            </div>
            <div className="space-y-3 text-xs">
              <div className="bg-cyan-50 p-3 rounded-xl border border-cyan-200 space-y-1">
                <p className="text-[10px] uppercase font-bold text-cyan-800">Rincian Unit & Siklus Cuci:</p>
                <p className="font-bold text-slate-900">{activeItemForWa?.customer?.name} — {activeItemForWa?.unit.brand} ({activeItemForWa?.unit.location})</p>
                <p className="text-slate-600 text-[11px]">
                  Terakhir Cuci: <b>{activeItemForWa?.lastWashDate}</b> • Jatuh Tempo 3 Bulan: <b className="text-cyan-700">{activeItemForWa?.dueDate}</b>
                </p>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Pilih Template Pesan WhatsApp</label>
                <select value={selectedTemplateId} onChange={e => setSelectedTemplateId(e.target.value)} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500 text-xs">
                  {whatsappTemplates.map((t: any) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Pratinjau Pesan yang Akan Terkirim:</label>
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 font-mono text-[11px] text-slate-700 whitespace-pre-wrap max-h-48 overflow-y-auto shadow-inner">
                  {(() => {
                    const tmp = whatsappTemplates.find((t: any) => t.id === selectedTemplateId);
                    if (!tmp || !activeItemForWa) return '';
                    const { unit, customer } = activeItemForWa;
                    return tmp.content
                      .replace(/\[NAMA_PELANGGAN\]/g, customer?.name || '')
                      .replace(/\[JENIS_JASA\]/g, 'Cuci Berkala 3 Bulan')
                      .replace(/\[MEREK_UNIT\]/g, `${unit.brand} (${unit.model})` || '')
                      .replace(/\[LOKASI_UNIT\]/g, unit.location || '')
                      .replace(/\[TANGGAL\]/g, activeItemForWa.dueDate || '')
                      .replace(/\[ALAMAT_PELANGGAN\]/g, customer?.address || '');
                  })()}
                </div>
              </div>
            </div>
            <div className="pt-2 flex justify-end space-x-2">
              <button type="button" onClick={() => setShowWaModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs cursor-pointer">Batal</button>
              <button type="button" onClick={sendReminderWa} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 cursor-pointer">
                <MessageSquare className="w-4 h-4"/>
                <span>Buka WhatsApp Sekarang</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 5. WHATSAPP TEMPLATE MANAGER VIEW
// ==========================================
function WhatsappTemplatesView({ whatsappTemplates, setWhatsappTemplates, showToast }) {
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [form, setForm] = useState({ title: '', content: '' });

  const handleOpenAdd = () => {
    setEditItem(null);
    setForm({ title: '', content: '' });
    setShowModal(true);
  };

  const handleOpenEdit = (tmp) => {
    setEditItem(tmp);
    setForm({ title: tmp.title, content: tmp.content });
    setShowModal(true);
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (!form.title || !form.content) {
      showToast('Judul dan isi template wajib diisi!', 'error');
      return;
    }
    if (editItem) {
      setWhatsappTemplates(whatsappTemplates.map(t => t.id === editItem.id ? { ...t, ...form } : t));
      showToast('Template WhatsApp berhasil diperbarui!');
    } else {
      const newTmp = {
        id: generateNextSequentialId(whatsappTemplates, 'TMP', 2),
        ...form
      };
      setWhatsappTemplates([...whatsappTemplates, newTmp]);
      showToast('Template WhatsApp baru berhasil ditambahkan!');
    }
    setShowModal(false);
  };

  const handleDelete = (id) => {
    setWhatsappTemplates(whatsappTemplates.filter(t => t.id !== id));
    showToast('Template berhasil dihapus.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Template Pesan WhatsApp & Kepuasan Pelanggan</h2>
          <p className="text-xs text-slate-500">Kelola template pesan pengingat, notifikasi, dan penilaian kepuasan untuk dikirimkan ke pelanggan.</p>
        </div>
        <button onClick={handleOpenAdd} className="bg-cyan-600 hover:bg-cyan-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-md flex items-center space-x-2">
          <Plus className="w-4 h-4"/>
          <span>Tambah Template Baru</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {whatsappTemplates.map(tmp => (
          <div key={tmp.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 relative">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[10px] font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">{tmp.id}</span>
                <h3 className="font-bold text-slate-900 text-base mt-1">{tmp.title}</h3>
              </div>
              <div className="flex space-x-1.5">
                <button onClick={() => handleOpenEdit(tmp)} className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl"><Edit2 className="w-3.5 h-3.5"/></button>
                <button onClick={() => handleDelete(tmp.id)} className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl"><Trash2 className="w-3.5 h-3.5"/></button>
              </div>
            </div>
            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap font-mono">
              {tmp.content}
            </div>
            <p className="text-[10px] text-slate-400 italic">Variabel: [NAMA_PELANGGAN], [JENIS_JASA], [MEREK_UNIT], [LOKASI_UNIT], [TANGGAL], [JAM_MULAI], [NAMA_TEKNISI], [CATATAN_LAPANGAN], [BIAYA_JASA], [NAMA_SPAREPART], [BIAYA_SPAREPART], [TOTAL_BIAYA], [NOMOR_INVOICE], [STATUS_INVOICE], [METODE_BAYAR], [REKENING_PEMBAYARAN], [NO_REKENING], [INFO_PEMBAYARAN]</p>
          </div>
        ))}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <h3 className="font-black text-slate-900 text-lg">{editItem ? 'Edit Template WhatsApp' : 'Tambah Template WhatsApp'}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600"><XCircle className="w-6 h-6"/></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Judul / Nama Template *</label>
                <input type="text" required placeholder="Contoh: Permintaan Penilaian Pelanggan" value={form.title} onChange={e => setForm({...form, title: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"/>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Isi Pesan Template *</label>
                <textarea rows={5} required value={form.content} onChange={e => setForm({...form, content: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono text-xs focus:outline-none focus:border-cyan-500" placeholder="Halo [NAMA_PELANGGAN]..."></textarea>
              </div>
            </div>
            <div className="pt-2 flex justify-end space-x-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-5 py-2 bg-cyan-600 text-white rounded-xl font-bold text-xs shadow-md">Simpan Template</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 6. MASTER TECHNICIANS & STAFF VIEW
// ==========================================
function TechniciansView({ technicians, setTechnicians, workOrders, showToast }) {
  const [showModal, setShowModal] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    username: '',
    password: 'password123',
    roleType: 'Teknisi Spesialis Cuci',
    specialty: 'cuci',
    active: true,
    commissionScheme: 'per_service',
    pin: '',
    isActivated: false,
    performanceNotes: ''
  });

  const generateAutoUsername = () => {
    const randNum = Math.floor(10000 + Math.random() * 90000);
    return `USR${randNum}`;
  };

  const handleOpenAdd = () => {
    setEditItem(null);
    setForm({
      name: '',
      phone: '',
      username: generateAutoUsername(),
      password: 'password123',
      roleType: 'Teknisi Spesialis Cuci',
      specialty: 'cuci',
      active: true,
      commissionScheme: 'per_service',
      pin: '',
      isActivated: false,
      performanceNotes: 'Karyawan / Teknisi baru'
    });
    setShowModal(true);
  };

  const handleOpenEdit = (tech) => {
    setEditItem(tech);
    setForm({
      name: tech.name,
      phone: tech.phone,
      username: tech.username || generateAutoUsername(),
      password: tech.password || 'password123',
      roleType: tech.roleType || 'Teknisi Spesialis Cuci',
      specialty: tech.specialty || 'cuci',
      active: tech.active,
      commissionScheme: tech.commissionScheme || (tech.name?.trim().toLowerCase() === 'threez' ? 'weekly_profit_share' : 'per_service'),
      pin: tech.pin || '',
      isActivated: Boolean(tech.isActivated),
      performanceNotes: tech.performanceNotes || ''
    });
    setShowModal(true);
  };

  const handleRoleTypeChange = (roleType) => {
    let specialty = 'cuci';
    if (roleType === 'Teknisi Spesialis Repair') specialty = 'repair';
    else if (roleType.includes('Helper')) specialty = 'helper';
    else if (roleType === 'Admin') specialty = 'admin';
    else if (roleType === 'Karyawan') specialty = 'staff';
    else if (roleType === 'Manager') specialty = 'manager';
    else specialty = 'cuci';

    setForm({ ...form, roleType, specialty });
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (!form.name || !form.phone || !form.username || !form.password) {
      showToast('Semua kolom wajib diisi (Nama, Telp, Username, Password)!', 'error');
      return;
    }
    if (form.pin && !/^\d{6}$/.test(form.pin)) {
      showToast('PIN teknisi harus terdiri dari 6 angka.', 'error');
      return;
    }
    if (form.isActivated && !/^\d{6}$/.test(form.pin)) {
      showToast('Akun berstatus aktif harus memiliki PIN 6 digit.', 'error');
      return;
    }

    const savedForm = { ...form, pin: form.pin || '', isActivated: Boolean(form.isActivated), commissionScheme: form.commissionScheme || 'per_service' };

    if (editItem) {
      setTechnicians(technicians.map(t => t.id === editItem.id ? { ...t, ...savedForm } : t));
      showToast('Data staf/teknisi berhasil diperbarui!');
    } else {
      const prefix = form.roleType.includes('Manager') ? 'MGR' : form.roleType.includes('Admin') ? 'STAFF' : form.roleType.includes('Helper') ? 'HELP' : form.roleType.includes('Repair') ? 'TECH-REP' : 'TECH';
      const newTech = {
        id: generateNextSequentialId(technicians, prefix, 2),
        ...savedForm,
        jobsCompleted: 0
      };
      setTechnicians([...technicians, newTech]);
      showToast('Staf atau teknisi baru berhasil ditambahkan!');
    }
    setShowModal(false);
  };

  const handleDelete = (id) => {
    setTechnicians(technicians.filter(t => t.id !== id));
    showToast('Staf/teknisi berhasil dihapus.');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Master Teknisi & Karyawan (Akses Login)</h2>
          <p className="text-xs text-slate-500">Kelola daftar teknisi, admin, karyawan, dan manager beserta username 8-karakter & password manual.</p>
        </div>
        <button onClick={handleOpenAdd} className="bg-cyan-600 hover:bg-cyan-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-md flex items-center space-x-2">
          <UserPlus className="w-4 h-4"/>
          <span>Tambah Staf / Teknisi Baru</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {technicians.map(tech => {
          const techJobs = workOrders.filter(w => w.technicianId === tech.id || w.helperId === tech.id);
          const completedCount = techJobs.filter(w => w.status === 'Selesai').length;
          return (
            <div key={tech.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4 relative">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[10px] font-mono font-bold text-cyan-700 bg-cyan-50 px-2 py-0.5 rounded">{tech.id}</span>
                  <h3 className="font-bold text-slate-900 text-base mt-1">{tech.name}</h3>
                </div>
                <span className={`text-[10px] px-2.5 py-1 rounded-full font-bold uppercase ${
                  tech.roleType?.includes('Repair')
                    ? 'bg-rose-100 text-rose-800'
                    : tech.roleType?.includes('Helper')
                    ? 'bg-amber-100 text-amber-800 border border-amber-200'
                    : tech.roleType?.includes('Cuci')
                    ? 'bg-cyan-100 text-cyan-800'
                    : 'bg-purple-100 text-purple-800'
                }`}>
                  {tech.roleType || tech.specialty}
                </span>
              </div>
              
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs space-y-1 font-mono">
                <p className="text-slate-600 flex items-center space-x-1">
                  <Lock className="w-3.5 h-3.5 text-slate-400"/>
                  <span>Username: <b>{tech.username || 'USR12345'}</b></span>
                </p>
                <p className="text-slate-600 flex items-center space-x-1">
                  <Key className="w-3.5 h-3.5 text-slate-400"/>
                  <span>Password: <b>{tech.password || '••••••••'}</b></span>
                </p>
                <p className="text-slate-600 flex items-center space-x-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                  <span>Status PIN: <b className={tech.isActivated || tech.pin ? 'text-emerald-700' : 'text-amber-700'}>{tech.isActivated || tech.pin ? 'Aktif' : 'Belum Aktif'}</b></span>
                </p>
                <p className="text-slate-600 flex items-center space-x-1">
                  <Key className="w-3.5 h-3.5 text-slate-400" />
                  <span>PIN: <b>{tech.pin || 'Belum dibuat'}</b></span>
                </p>
              </div>

              <p className="text-xs text-slate-600">Telp/WA: <b>{tech.phone}</b></p>
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs space-y-1">
                <p className="text-slate-500">Total Tugas: <b className="text-slate-800">{techJobs.length}</b></p>
                <p className="text-slate-500">Selesai: <b className="text-emerald-600">{completedCount}</b></p>
              </div>
              <p className="text-[11px] text-slate-500 italic">Catatan: {tech.performanceNotes}</p>
              <div className="pt-3 border-t border-slate-100 flex flex-wrap justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const whatsappPhone = toWhatsAppPhone(tech.phone || '');
                    if (!whatsappPhone) {
                      showToast(`Nomor HP ${tech.name} belum diisi.`, 'error');
                      return;
                    }
                    const invitePhone = encodeURIComponent(tech.phone || '');
                    const message = `Halo ${tech.name}, silakan aktivasi akun teknisi Coolpro AC Jakarta Anda melalui link berikut: https://coolpro-ac-system.vercel.app/?invite=${invitePhone} . Di sana Anda cukup verifikasi nomor HP dan buat PIN 6 digit pribadi untuk login cepat.`;
                    window.open(`https://wa.me/${whatsappPhone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-[11px] font-bold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Kirim Undangan WA</span>
                </button>
                <div className="flex space-x-2">
                <button onClick={() => handleOpenEdit(tech)} className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl"><Edit2 className="w-3.5 h-3.5"/></button>
                <button onClick={() => handleDelete(tech.id)} className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl"><Trash2 className="w-3.5 h-3.5"/></button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSave} className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <h3 className="font-black text-slate-900 text-lg">{editItem ? 'Edit Staf / Teknisi' : 'Tambah Staf / Teknisi Baru'}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600"><XCircle className="w-6 h-6"/></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nama Lengkap *</label>
                <input type="text" required value={form.name} onChange={e => setForm({...form, name: e.target.value, commissionScheme: e.target.value.trim().toLowerCase() === 'threez' ? 'weekly_profit_share' : form.commissionScheme})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"/>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Username Login (Otomatis 8 Karakter)</label>
                  <input type="text" required value={form.username} onChange={e => setForm({...form, username: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono font-bold text-cyan-700 focus:outline-none focus:border-cyan-500"/>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Password Manual (Dapat Diubah) *</label>
                  <input type="text" required value={form.password} onChange={e => setForm({...form, password: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono font-bold text-slate-800 focus:outline-none focus:border-cyan-500"/>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-bold text-slate-700">
                  PIN Teknisi (6 digit)
                  <input type="text" inputMode="numeric" maxLength={6} value={form.pin} onChange={e => setForm({ ...form, pin: e.target.value.replace(/\D/g, '').slice(0, 6) })} placeholder="Kosongkan jika belum dibuat" className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono focus:outline-none focus:border-cyan-500" />
                </label>
                <label className="flex items-center gap-2 self-end rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs font-bold text-slate-700">
                  <input type="checkbox" checked={form.isActivated} onChange={e => setForm({ ...form, isActivated: e.target.checked })} className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500" />
                  Akun PIN aktif
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">No. Telepon / WhatsApp *</label>
                  <input type="text" required value={form.phone} onChange={e => setForm({...form, phone: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"/>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Pilih Jabatan / Role *</label>
                  <select value={form.roleType} onChange={e => handleRoleTypeChange(e.target.value)} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    <option value="Teknisi Spesialis Cuci">Teknisi Spesialis Cuci</option>
                    <option value="Teknisi Spesialis Repair">Teknisi Spesialis Repair</option>
                    <option value="Helper">Helper (Asisten Teknisi)</option>
                    <option value="Admin">Admin</option>
                    <option value="Karyawan">Karyawan</option>
                    <option value="Manager">Manager</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Catatan Performa / Keterangan</label>
                <textarea rows={2} value={form.performanceNotes} onChange={e => setForm({...form, performanceNotes: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"></textarea>
              </div>
              {(form.roleType || '').includes('Teknisi') && (
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Skema Komisi</label>
                  <select value={form.commissionScheme} onChange={e => setForm({...form, commissionScheme: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    <option value="per_service">Per Jasa (umum)</option>
                    <option value="weekly_profit_share">Bagi Hasil Mingguan (Threez)</option>
                  </select>
                </div>
              )}
            </div>
            <div className="pt-2 flex justify-end space-x-2">
              <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-5 py-2 bg-cyan-600 text-white rounded-xl font-bold text-xs shadow-md">Simpan Staf</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 7. SCHEDULE VIEW
// ==========================================
function ScheduleView({ workOrders, technicians, customers, units, todayStr, onCreateWorkOrder, onOpenWorkOrder, onCreateCustomerAndWorkOrder, isCloudLoaded, showToast }: any) {
  const currentToday = todayStr || '2026-10-25';
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedTechId, setSelectedTechId] = useState('all');
  const [showQuickChoice, setShowQuickChoice] = useState(false);
  const [quickCreateSlot, setQuickCreateSlot] = useState<any>(null);
  const [showNewCustomerForm, setShowNewCustomerForm] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', whatsapp: '', address: '', district: '', city: 'Jakarta Selatan', mapLink: '', notes: '' });
  const [newCustomerUnits, setNewCustomerUnits] = useState<any[]>([{ brand: 'Daikin', pk: '1 PK', type: 'Split Wall', location: 'Ruang Tamu' }]);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);
  const openQuickCreate = (slot: any = null) => {
    if (!isCloudLoaded) { showToast('Data cloud belum selesai dimuat.', 'error'); return; }
    setQuickCreateSlot(slot);
    setShowQuickChoice(true);
  };
  const openExistingCustomerWorkOrder = () => {
    onCreateWorkOrder(quickCreateSlot || {});
    setShowQuickChoice(false);
    setQuickCreateSlot(null);
  };
  const openNewCustomerForm = () => {
    setShowQuickChoice(false);
    setShowNewCustomerForm(true);
  };
  const saveNewCustomerForWorkOrder = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isCloudLoaded) { showToast('Data cloud belum selesai dimuat.', 'error'); return; }
    if (!newCustomer.name.trim() || !newCustomer.phone.trim() || !newCustomer.address.trim() || !newCustomerUnits.length) {
      showToast('Nama, nomor WA/HP, alamat, dan minimal satu unit wajib diisi.', 'error');
      return;
    }
    const customer = {
      id: generateNextSequentialId(customers, 'CUST', 3),
      name: newCustomer.name.trim(),
      phone: newCustomer.phone.trim(),
      whatsapp: newCustomer.whatsapp.trim() || newCustomer.phone.trim(),
      address: newCustomer.address.trim(),
      district: newCustomer.district.trim(),
      city: newCustomer.city,
      mapLink: newCustomer.mapLink.trim(),
      notes: newCustomer.notes.trim(),
      createdAt: currentToday
    };
    const usedUnits = [...units];
    const addedUnits = newCustomerUnits.map((unit: any) => {
      const newUnit = {
        id: generateNextSequentialId(usedUnits, 'UNIT', 3),
        customerId: customer.id,
        brand: unit.brand.trim(),
        model: unit.brand.trim(),
        type: unit.type,
        pk: unit.pk,
        serialNo: '',
        location: unit.location.trim(),
        installDate: currentToday,
        warrantyStatus: 'Aktif',
        warrantyExpiry: '',
        notes: ''
      };
      usedUnits.push(newUnit);
      return newUnit;
    });
    setIsSavingCustomer(true);
    try {
      await onCreateCustomerAndWorkOrder(customer, addedUnits, quickCreateSlot || {});
      setQuickCreateSlot(null);
      setShowNewCustomerForm(false);
      setNewCustomer({ name: '', phone: '', whatsapp: '', address: '', district: '', city: 'Jakarta Selatan', mapLink: '', notes: '' });
      setNewCustomerUnits([{ brand: 'Daikin', pk: '1 PK', type: 'Split Wall', location: 'Ruang Tamu' }]);
    } catch (error) {
      console.error('Gagal menyimpan customer/unit dari kalender:', error);
      showToast(error instanceof Error ? error.message : 'Customer dan unit gagal disimpan.', 'error');
    } finally {
      setIsSavingCustomer(false);
    }
  };
  const baseDate = new Date(`${currentToday}T12:00:00`);
  const dayOfWeek = baseDate.getDay();
  const monday = new Date(baseDate);
  monday.setDate(baseDate.getDate() + (dayOfWeek === 0 ? -6 : 1 - dayOfWeek) + weekOffset * 7);
  const weekDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return { date, dateKey, name: date.toLocaleDateString('id-ID', { weekday: 'long' }) };
  });
  const weekDateKeys = new Set(weekDays.map(day => day.dateKey));
  const eligibleTechnicians = technicians.filter((tech: any) => {
    const role = `${tech.roleType || ''} ${tech.specialty || ''}`.toLowerCase();
    return tech.active !== false && (role.includes('teknisi') || role.includes('helper') || role.includes('cuci') || role.includes('repair'));
  });
  const weekOrders = workOrders.filter((wo: any) => weekDateKeys.has(wo.scheduleDate));
  const visibleOrders = selectedTechId === 'all'
    ? weekOrders
    : weekOrders.filter((wo: any) => wo.technicianId === selectedTechId || wo.helperId === selectedTechId);
  const standardSlots = ['10:00', '13:00', '16:00'];
  const extraSlots: string[] = Array.from(new Set<string>(weekOrders.map((wo: any) => wo.startTime || 'Tanpa jam')))
    .filter((time: string) => !standardSlots.includes(time));
  const slots: string[] = [...standardSlots, ...extraSlots].sort((a: string, b: string) => {
    if (a === 'Tanpa jam') return 1;
    if (b === 'Tanpa jam') return -1;
    const toMinutes = (time: string) => {
      const match = /^(\d{1,2}):(\d{2})$/.exec(time);
      return match ? Number(match[1]) * 60 + Number(match[2]) : Number.MAX_SAFE_INTEGER;
    };
    return toMinutes(a) - toMinutes(b);
  });
  const getStatusClass = (status: string) => status === 'Selesai'
    ? 'bg-emerald-100 text-emerald-800'
    : status === 'Sedang dikerjakan'
      ? 'bg-cyan-100 text-cyan-800'
      : status?.includes('Persetujuan')
        ? 'bg-amber-100 text-amber-800'
        : status === 'Terjadwal'
          ? 'bg-blue-100 text-blue-800'
          : 'bg-slate-100 text-slate-700';
  const slotHasStarted = (wo: any, slot: string) => {
    if (slot === 'Tanpa jam' || !wo.startTime) return slot === 'Tanpa jam';
    const toMinutes = (time: string) => {
      const match = /^(\d{1,2}):(\d{2})$/.exec(time);
      return match ? Number(match[1]) * 60 + Number(match[2]) : null;
    };
    const slotMinutes = toMinutes(slot);
    const startMinutes = toMinutes(wo.startTime);
    const endMinutes = wo.endTime ? toMinutes(wo.endTime) : null;
    return slotMinutes !== null && startMinutes !== null && startMinutes <= slotMinutes && (endMinutes === null || endMinutes > slotMinutes);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Jadwal Kunjungan Teknisi & Kalender</h2>
          <p className="text-xs text-slate-500">Kalender mingguan Senin sampai Minggu, termasuk jam kerja tambahan.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setWeekOffset(value => value - 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Minggu Sebelumnya</button>
          <button type="button" onClick={() => setWeekOffset(0)} className="rounded-lg bg-cyan-700 px-3 py-2 text-xs font-bold text-white hover:bg-cyan-800">Minggu Ini</button>
          <button type="button" onClick={() => setWeekOffset(value => value + 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Minggu Berikutnya</button>
          <select value={selectedTechId} onChange={event => setSelectedTechId(event.target.value)} aria-label="Filter teknisi" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 focus:outline-none focus:border-cyan-500">
            <option value="all">Semua Teknisi</option>
            {eligibleTechnicians.map((tech: any) => <option key={tech.id} value={tech.id}>{tech.name}</option>)}
          </select>
          <button type="button" onClick={() => openQuickCreate()} className="rounded-lg bg-cyan-600 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-cyan-700">+ Tambah WO Baru</button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full table-fixed border-collapse text-left text-xs">
          <thead>
            <tr className="bg-slate-900 text-white">
              <th className="w-24 border-r border-slate-700 p-3">Jam</th>
              {weekDays.map(day => <th key={day.dateKey} className={`min-w-0 border-r border-slate-700 p-3 ${day.dateKey === currentToday ? 'bg-cyan-800' : ''}`}>
                <span className="block font-bold capitalize">{day.name}</span>
                <span className="mt-0.5 block text-[10px] font-medium text-slate-300">{day.date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
              </th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {slots.map(slot => <tr key={slot}>
              <th className="border-r border-slate-200 bg-slate-50 p-3 align-top font-mono font-black text-slate-700">{slot}</th>
              {weekDays.map(day => {
                const cellOrders = visibleOrders.filter((wo: any) => wo.scheduleDate === day.dateKey && (slot === 'Tanpa jam' ? !wo.startTime : wo.startTime === slot));
                const busyTechIds = new Set(weekOrders.filter((wo: any) => wo.scheduleDate === day.dateKey && slotHasStarted(wo, slot)).flatMap((wo: any) => [wo.technicianId, wo.helperId]).filter(Boolean));
                const available = eligibleTechnicians.filter((tech: any) => (selectedTechId === 'all' || tech.id === selectedTechId) && !busyTechIds.has(tech.id));
                return <td key={day.dateKey} className="h-28 min-w-0 border-r border-slate-200 p-2 align-top">
                  <div className="min-w-0 space-y-2">
                    {cellOrders.map((wo: any) => {
                      const customer = customers.find((item: any) => item.id === wo.customerId);
                      const technician = technicians.find((item: any) => item.id === wo.technicianId);
                      const helper = technicians.find((item: any) => item.id === wo.helperId);
                      const address = customer?.address || wo.address || '';
                      const city = customer?.city || customer?.kota || wo.city || wo.kota || '';
                      const district = customer?.district || customer?.kecamatan || wo.district || wo.kecamatan || '';
                      const locationLabel = [district, city].filter(Boolean).join(', ') || city || district;
                      const unitCount = Array.isArray(wo.units) && wo.units.length
                        ? wo.units.length
                        : Array.isArray(wo.selectedUnits) && wo.selectedUnits.length
                          ? wo.selectedUnits.length
                          : Number(wo.qty) || (wo.unitId ? 1 : 0);
                      const serviceNames = [
                        ...(Array.isArray(wo.units) ? wo.units.flatMap((item: any) => item.serviceNames || []) : []),
                        ...(Array.isArray(wo.selectedUnits) ? wo.selectedUnits.flatMap((item: any) => item.serviceNames || []) : []),
                        ...(Array.isArray(wo.services) ? wo.services.map((service: any) => typeof service === 'string' ? service : service?.name) : wo.services ? [wo.services] : []),
                        wo.serviceName,
                        ...(Array.isArray(wo.jobTypes) ? wo.jobTypes : [wo.jobType])
                      ].filter((service: any, index: number, services: any[]) => typeof service === 'string' && service.trim() && services.indexOf(service) === index);
                      const serviceLabel = serviceNames.join(', ') || '-';
                      return <button key={wo.id} type="button" onClick={() => onOpenWorkOrder?.(wo)} className="w-full max-w-full min-w-0 cursor-pointer overflow-hidden rounded-lg border border-slate-200 bg-white p-2 text-left shadow-sm transition hover:ring-2 hover:ring-cyan-500 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-cyan-500">
                        <div className="flex min-w-0 items-start justify-between gap-1"><b className="min-w-0 break-all font-mono text-cyan-800">{wo.id}</b><span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${getStatusClass(wo.status)}`}>{wo.status || 'Status'}</span></div>
                        <p className="mt-1 whitespace-normal break-words leading-snug font-bold text-slate-900" title={customer?.name}>{customer?.name || 'Pelanggan tidak ditemukan'}</p>
                        {address && <p className="mt-0.5 line-clamp-2 whitespace-normal break-words text-[10px] leading-snug text-slate-500" title={address}>{address}</p>}
                        {locationLabel && <p className="mt-0.5 whitespace-normal break-words leading-snug text-[10px] font-semibold text-cyan-700" title={locationLabel}>{locationLabel}</p>}
                        <p className="mt-0.5 line-clamp-2 whitespace-normal break-words text-[10px] leading-snug text-slate-700" title={serviceLabel}>Layanan: {serviceLabel}</p>
                        <p className="whitespace-normal break-words leading-snug text-[10px] text-slate-700">{unitCount} Unit</p>
                        <p className="mt-0.5 whitespace-normal break-words leading-snug text-[10px] font-semibold text-slate-700" title={technician?.name}>Teknisi: {technician?.name || '-'}</p>
                        <p className="whitespace-normal break-words leading-snug text-[10px] text-slate-500" title={helper?.name}>Helper: {helper?.name || '-'}</p>
                      </button>;
                    })}
                    {available.length > 0 && <button type="button" onClick={() => openQuickCreate({ scheduleDate: day.dateKey, startTime: slot === 'Tanpa jam' ? '09:00' : slot })} className="w-full max-w-full min-w-0 cursor-pointer overflow-hidden rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-left transition hover:border-emerald-400 hover:bg-emerald-100 focus:outline-none focus:ring-2 focus:ring-emerald-400">
                      <span className="block whitespace-normal break-words leading-snug font-bold text-emerald-800">Tersedia · + Buat WO</span>
                      <span className="mt-0.5 block whitespace-normal break-words text-[10px] leading-relaxed text-emerald-800">{available.map((tech: any) => tech.name).join(', ')}</span>
                    </button>}
                    {!cellOrders.length && !available.length && <span className="text-[10px] text-slate-400">Tidak ada teknisi tersedia</span>}
                  </div>
                </td>;
              })}
            </tr>)}
          </tbody>
        </table>
      </div>
      {showQuickChoice && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4">
        <div className="w-full max-w-xl rounded-3xl bg-white p-6 shadow-2xl">
          <div className="mb-5 flex items-start justify-between"><div><h3 className="text-xl font-black text-slate-900">Buat Work Order</h3><p className="mt-1 text-xs text-slate-500">{quickCreateSlot?.scheduleDate ? `Jadwal: ${quickCreateSlot.scheduleDate} pukul ${quickCreateSlot.startTime}` : 'Pilih cara menambahkan pelanggan.'}</p></div><button type="button" onClick={() => setShowQuickChoice(false)} className="text-slate-400 hover:text-slate-700"><XCircle/></button></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={openExistingCustomerWorkOrder} className="flex min-h-36 flex-col items-center justify-center rounded-2xl border-2 border-cyan-200 bg-cyan-50 p-5 text-center transition hover:border-cyan-500 hover:bg-cyan-100"><Users className="mb-3 h-8 w-8 text-cyan-700"/><span className="text-base font-black text-cyan-900">Customer yang Sudah Ada</span><span className="mt-1 text-xs text-cyan-800">Pilih customer di form WO</span></button>
            <button type="button" onClick={openNewCustomerForm} className="flex min-h-36 flex-col items-center justify-center rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-5 text-center transition hover:border-emerald-500 hover:bg-emerald-100"><UserPlus className="mb-3 h-8 w-8 text-emerald-700"/><span className="text-base font-black text-emerald-900">Customer Baru</span><span className="mt-1 text-xs text-emerald-800">Tambah customer dan unit AC</span></button>
          </div>
        </div>
      </div>}
      {showNewCustomerForm && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4">
        <form onSubmit={saveNewCustomerForWorkOrder} className="max-h-[92vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl">
          <div className="flex items-start justify-between"><div><h3 className="text-xl font-black text-slate-900">Tambah Pelanggan & Unit Baru</h3><p className="mt-1 text-xs text-slate-500">Setelah disimpan, form Buat WO akan terbuka otomatis.</p></div><button type="button" onClick={() => setShowNewCustomerForm(false)} className="text-slate-400 hover:text-slate-700"><XCircle/></button></div>
          <section className="space-y-3">
            <h4 className="font-bold text-slate-900">Data Pelanggan Baru</h4>
            <label className="block text-xs font-bold text-slate-700">Nama Lengkap Pelanggan *<input required placeholder="Contoh: Ibu Sandra Wijaya / PT Mitra Abadi" value={newCustomer.name} onChange={event => setNewCustomer({ ...newCustomer, name: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 p-2.5"/></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-700">No. Telepon / HP *<input required placeholder="08123456789" value={newCustomer.phone} onChange={event => setNewCustomer({ ...newCustomer, phone: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 p-2.5"/></label>
              <label className="text-xs font-bold text-slate-700">No. WhatsApp (opsional)<input placeholder="Otomatis sama dengan no HP jika dikosongkan" value={newCustomer.whatsapp} onChange={event => setNewCustomer({ ...newCustomer, whatsapp: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 p-2.5"/></label>
            </div>
            <label className="block text-xs font-bold text-slate-700">Alamat Lengkap *<textarea required rows={2} placeholder="Jl. Thamrin No. 10, RT 02 / RW 05" value={newCustomer.address} onChange={event => setNewCustomer({ ...newCustomer, address: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 p-2.5"/></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-700">Kecamatan<select value={newCustomer.district} onChange={event => setNewCustomer({ ...newCustomer, district: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 p-2.5"><option value="">Pilih kecamatan</option>{(JAKARTA_DISTRICTS[newCustomer.city] || []).map(district => <option key={district} value={district}>{district}</option>)}</select></label>
              <label className="text-xs font-bold text-slate-700">Kota / Wilayah<select value={newCustomer.city} onChange={event => setNewCustomer({ ...newCustomer, city: event.target.value, district: '' })} className="mt-1 w-full rounded-xl border border-slate-300 p-2.5">{JAKARTA_CITIES.map(city => <option key={city} value={city}>{city}</option>)}</select></label>
            </div>
            <label className="block text-xs font-bold text-slate-700">Link Shareloc Google Maps (URL)<input type="url" placeholder="https://maps.google.com/?q=..." value={newCustomer.mapLink} onChange={event => setNewCustomer({ ...newCustomer, mapLink: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 p-2.5"/></label>
            <label className="block text-xs font-bold text-slate-700">Catatan Khusus Pelanggan / Patokan Rumah<textarea rows={2} placeholder="Contoh: Rumah pagar hitam samping masjid, parkir di garasi dalam" value={newCustomer.notes} onChange={event => setNewCustomer({ ...newCustomer, notes: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-300 p-2.5"/></label>
          </section>
          <section className="space-y-3">
            <div className="flex items-center justify-between"><h4 className="font-bold text-slate-900">Unit AC</h4><button type="button" onClick={() => setNewCustomerUnits([...newCustomerUnits, { brand: 'Daikin', pk: '1 PK', type: 'Split Wall', location: '' }])} className="rounded-lg bg-cyan-50 px-3 py-2 text-xs font-bold text-cyan-800"><Plus className="mr-1 inline h-3.5 w-3.5"/>Tambah Unit</button></div>
            {newCustomerUnits.map((unit: any, index: number) => <div key={index} className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
              <label className="text-xs font-bold">Merk *<select required value={unit.brand} onChange={event => setNewCustomerUnits(newCustomerUnits.map((item, rowIndex) => rowIndex === index ? { ...item, brand: event.target.value } : item))} className="mt-1 w-full rounded-lg border bg-white p-2"><option value="">Pilih Merk</option>{AC_BRANDS.map(brand => <option key={brand}>{brand}</option>)}</select></label>
              <label className="text-xs font-bold">PK<select value={unit.pk} onChange={event => setNewCustomerUnits(newCustomerUnits.map((item, rowIndex) => rowIndex === index ? { ...item, pk: event.target.value } : item))} className="mt-1 w-full rounded-lg border bg-white p-2">{['0.5 PK', '0.75 PK', '1 PK', '1.5 PK', '2 PK', '2.5 PK', '3 PK'].map(pk => <option key={pk}>{pk}</option>)}</select></label>
              <label className="text-xs font-bold">Tipe<select value={unit.type} onChange={event => setNewCustomerUnits(newCustomerUnits.map((item, rowIndex) => rowIndex === index ? { ...item, type: event.target.value } : item))} className="mt-1 w-full rounded-lg border bg-white p-2">{['Split Wall', 'Cassette', 'Central', 'Portable', 'Floor Standing', 'Duct'].map(type => <option key={type}>{type}</option>)}</select></label>
              <div className="flex items-end gap-2"><label className="flex-1 text-xs font-bold">Ruangan *<input required value={unit.location} onChange={event => setNewCustomerUnits(newCustomerUnits.map((item, rowIndex) => rowIndex === index ? { ...item, location: event.target.value } : item))} placeholder="Contoh: Kamar utama" className="mt-1 w-full rounded-lg border bg-white p-2"/></label>{newCustomerUnits.length > 1 && <button type="button" onClick={() => setNewCustomerUnits(newCustomerUnits.filter((_, rowIndex) => rowIndex !== index))} className="rounded-lg bg-rose-50 p-2 text-rose-600" aria-label="Hapus unit"><Trash2 className="h-4 w-4"/></button>}</div>
            </div>)}
          </section>
          <div className="flex justify-end gap-2 border-t pt-4"><button type="button" onClick={() => setShowNewCustomerForm(false)} className="rounded-xl border px-4 py-2 text-xs font-bold">Batal</button><button type="submit" disabled={isSavingCustomer || !isCloudLoaded} className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white disabled:opacity-50">{isSavingCustomer ? 'Menyimpan...' : 'Simpan & Buat WO'}</button></div>
        </form>
      </div>}
    </div>
  );
}

// ==========================================
// 8. WORK ORDERS VIEW (With Multiple Service Types Selection & Admin Invoice Sender)
// ==========================================
// 8. WORK ORDERS VIEW (With Multiple Service Types, Admin Manual Delete & WA Invoicing)
// ==========================================
// Memoized Work Orders Table: prevents table re-renders while typing/editing in the Create/Edit WO modal
const WorkOrdersTable = memo(function WorkOrdersTable({
  filteredWorkOrders,
  customersMap,
  techniciansMap,
  unitsMap,
  formatIDR,
  searchTerm,
  statusFilter,
  onResetFilter,
  actionsRef
}: any) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200 text-slate-400 uppercase font-semibold">
            <th className="pb-3">No. WO</th>
            <th className="pb-3">Pelanggan</th>
            <th className="pb-3">Jenis Jasa (Multiple)</th>
            <th className="pb-3">Permintaan Tindakan (On-Site)</th>
            <th className="pb-3">Total Biaya</th>
            <th className="pb-3">Status</th>
            <th className="pb-3 text-right">Aksi / Opsi Admin</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {filteredWorkOrders.map((wo: any) => {
            const cust = customersMap.get(wo.customerId);
            const tech = techniciansMap.get(wo.technicianId);
            const helper = wo.helperId ? techniciansMap.get(wo.helperId) : null;
            const unit = wo.unitId ? unitsMap.get(wo.unitId) : null;
            const hasUnreadRequest = wo.onSiteRequestNotes && !wo.onSiteRequestRead;
            const jobTypesStr = wo.jobTypes ? wo.jobTypes.join(', ') : (wo.jobType || '-');

            return (
              <tr key={wo.id} className={`hover:bg-slate-50 transition-colors ${hasUnreadRequest ? 'bg-rose-50/70' : ''}`}>
                <td className="py-3 align-top font-mono font-bold text-cyan-700">
                  <div>{wo.id}</div>
                  {wo.scheduleDate && (
                    <div className="mt-1 inline-flex items-center gap-1 rounded bg-cyan-50 px-1.5 py-0.5 font-sans text-[10px] font-semibold text-slate-600">
                      <CalendarDays className="h-3 w-3 shrink-0 text-cyan-700" />
                      <span>{new Date(`${wo.scheduleDate}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}{wo.startTime ? ` · ${wo.startTime}` : ''}</span>
                    </div>
                  )}
                </td>
                <td className="py-3 font-bold text-slate-900">
                  <div>{cust?.name || '-'}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-1 text-[12px] font-bold text-slate-800">
                    <span>Teknisi: {tech?.name || '-'}</span>
                    {helper && (
                      <span className="bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-semibold text-[9px] border border-amber-200">
                        Helper: {helper.name}
                      </span>
                    )}
                  </div>
                </td>
                <td className="py-3 text-slate-600 font-medium">
                  {wo.units && wo.units.length > 1 ? (
                    <div className="space-y-1">
                      <div className="flex items-center space-x-1.5">
                        <span className="bg-cyan-100 text-cyan-800 font-black text-[10px] px-2 py-0.5 rounded border border-cyan-200 shrink-0">
                          {wo.units.length} Unit AC
                        </span>
                        <span className="text-slate-900 font-bold text-xs truncate max-w-[200px]">{jobTypesStr}</span>
                      </div>
                      <div className="space-y-0.5 pl-0.5">
                        {wo.units.map((uItem: any, i: number) => {
                          const uObj = unitsMap.get(uItem.unitId);
                          return (
                            <div key={i} className="text-[10.5px] text-slate-500 leading-tight">
                              • <span className="font-semibold text-slate-700">{uObj ? `${uObj.brand} (${uObj.location || uObj.pk || '1 PK'})` : uItem.unitId}:</span>{' '}
                              <span className="text-cyan-700 font-medium">{uItem.serviceNames?.join(', ') || '-'}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="font-bold text-slate-900">{jobTypesStr}</div>
                      {unit && (
                        <div className="text-[10.5px] text-slate-500 mt-0.5">
                          Unit: <span className="font-semibold text-slate-700">{unit.brand} {unit.model ? `(${unit.model})` : ''}</span> • {unit.location} ({unit.pk || '1 PK'})
                        </div>
                      )}
                    </div>
                  )}
                  {wo.partsUsed && Array.isArray(wo.partsUsed) && wo.partsUsed.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {wo.partsUsed.map((p: any, pIdx: number) => (
                        <span key={pIdx} className="inline-flex items-center space-x-1 text-[9.5px] bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200">
                          <Package className="w-2.5 h-2.5 text-cyan-600" />
                          <span>{p.name} ({p.qty} {p.unit})</span>
                        </span>
                      ))}
                    </div>
                  )}
                </td>
                <td className="py-3">
                  {wo.onSiteRequestNotes ? (
                    <div className="flex items-center space-x-1.5">
                      {hasUnreadRequest && (
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping shrink-0" title="Belum dibaca Admin"></span>
                      )}
                      <span className={`font-medium ${hasUnreadRequest ? 'text-rose-900 font-bold' : 'text-slate-700'}`}>
                        {wo.onSiteRequestNotes}
                      </span>
                    </div>
                  ) : (
                    <span className="text-slate-400 italic">Tidak ada permintaan</span>
                  )}
                </td>
                <td className="py-3">
                  <div className="font-bold text-slate-900">{formatIDR(wo.totalCost)}</div>
                  {wo.partsFee > 0 && (
                    <div className="text-[10px] text-slate-500 font-mono">
                      Jasa {formatIDR(wo.serviceFee)} + Part {formatIDR(wo.partsFee)}
                    </div>
                  )}
                  {Number(wo.discount) > 0 && (
                    <div className="mt-0.5 space-y-0.5">
                      <div className="inline-flex items-center space-x-1 text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-bold border border-emerald-200">
                        <Tag className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
                        <span>-{formatIDR(wo.discount)}</span>
                        {wo.discountsApplied && wo.discountsApplied.length > 1 && (
                          <span className="bg-emerald-600 text-white text-[8.5px] px-1 rounded-full font-black">
                            {wo.discountsApplied.length} Kupon
                          </span>
                        )}
                      </div>
                      {wo.discountsApplied && wo.discountsApplied.length > 1 && (
                        <div className="text-[9.5px] text-slate-500 font-mono truncate max-w-[140px]" title={wo.discountsApplied.map((d: any) => `[${d.code}] ${d.name}: -${formatIDR(d.amount)}`).join(' | ')}>
                          {wo.discountsApplied.map((d: any) => d.code).join(' + ')}
                        </div>
                      )}
                    </div>
                  )}
                </td>
                <td className="py-3">
                  <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${wo.status === 'Selesai' ? 'bg-emerald-100 text-emerald-800' : wo.status === 'Menunggu Persetujuan Pelanggan' ? 'bg-amber-100 text-amber-800 animate-pulse' : 'bg-blue-100 text-blue-800'}`}>
                    {wo.status}
                  </span>
                </td>
                <td className="py-3 text-right">
                  <div className="flex items-center justify-end space-x-1.5">
                    {wo.onSiteRequestNotes && !wo.adminApprovedForTech && (
                      <button onClick={() => actionsRef.current.onApprove(wo)} className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg shadow-sm text-[10px] flex items-center space-x-1 cursor-pointer" title="Setujui Tindakan & Beri Izin Teknisi">
                        <CheckCircle2 className="w-3.5 h-3.5"/>
                        <span>Setujui</span>
                      </button>
                    )}
                    {/* Tombol Cetak Otomatis SPK Fisik ke Printer */}
                    <button
                      type="button"
                      onClick={() => actionsRef.current.onPrintSpk(wo)}
                      className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-cyan-400 hover:text-white rounded-lg shadow-xs flex items-center space-x-1 text-[11px] font-bold cursor-pointer transition-all"
                      title="Cetak Otomatis SPK Fisik (A4) ke Printer"
                    >
                      <Printer className="w-3.5 h-3.5 text-cyan-400" />
                      <span className="hidden xl:inline">Cetak SPK</span>
                    </button>

                    {/* Tombol Cepat Selesaikan WO & Buat Invoice Otomatis */}
                    {wo.status !== 'Selesai' && (
                      <button
                        type="button"
                        onClick={() => actionsRef.current.onQuickComplete(wo)}
                        className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-xs flex items-center space-x-1 text-[11px] font-bold cursor-pointer transition-all"
                        title="Tandai Selesai & Terbitkan Invoice Fisik Otomatis"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                        <span className="hidden xl:inline">Selesai & Inv</span>
                      </button>
                    )}

                    <button onClick={() => actionsRef.current.onEdit(wo)} className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg shadow-sm cursor-pointer" title="Edit Work Order">
                      <Edit2 className="w-3.5 h-3.5"/>
                    </button>
                    <button onClick={() => actionsRef.current.onOpenWa(wo)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg shadow-sm flex items-center space-x-1 cursor-pointer" title="Kirim Invoice / Info via WhatsApp">
                      <Send className="w-3.5 h-3.5"/>
                      <span className="hidden sm:inline">WA Invoice</span>
                    </button>
                    {/* Manual Delete Button for Admin */}
                    <button
                      type="button"
                      onClick={() => actionsRef.current.onRequestDelete(wo)}
                      className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-600 hover:text-rose-700 rounded-lg shadow-sm border border-rose-200 hover:border-rose-300 transition-all cursor-pointer"
                      title="Hapus Work Order Secara Manual (Admin)"
                    >
                      <Trash2 className="w-3.5 h-3.5"/>
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}

          {filteredWorkOrders.length === 0 && (
            <tr>
              <td colSpan={7} className="py-12 text-center text-slate-400">
                <div className="max-w-xs mx-auto space-y-2">
                  <FileText className="w-10 h-10 text-slate-300 mx-auto" />
                  <p className="font-bold text-slate-700 text-sm">Tidak ada Work Order ditemukan</p>
                  <p className="text-xs text-slate-500">Coba ubah kata kunci pencarian atau ganti filter status.</p>
                  {(searchTerm || statusFilter !== 'ALL') && (
                    <button
                      type="button"
                      onClick={onResetFilter}
                      className="mt-2 px-3 py-1 bg-cyan-50 hover:bg-cyan-100 text-cyan-700 font-bold rounded-lg text-xs cursor-pointer"
                    >
                      Reset Filter
                    </button>
                  )}
                </div>
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
});

function WorkOrdersView({
  workOrders,
  setWorkOrders,
  customers,
  units,
  setUnits,
  technicians,
  serviceTypes,
  whatsappTemplates,
  inventory = [],
  setInventory = null,
  checkScheduleConflict,
  showToast,
  formatIDR,
  role = 'Admin',
  invoices = [],
  setInvoices = null,
  todayStr,
  systemDateInfo,
  discounts = [],
  companySettings = {},
  handleRefreshData = null,
  isRefreshing = false,
  saveWorkOrdersToCloud,
  pendingScheduleCreate,
  onScheduleCreateHandled,
  pendingScheduleOpenWO,
  onScheduleWorkOrderOpenHandled
}: any) {
  const currentToday = todayStr || '2026-10-25';
  const [showModal, setShowModal] = useState(false);
  const [editWoItem, setEditWoItem] = useState<any>(null);
  const [showWaModal, setShowWaModal] = useState(false);
  const [activeWoForWa, setActiveWoForWa] = useState<any>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState(whatsappTemplates[0]?.id || '');

  // Quick Print SPK & Invoice Modal states
  const [quickSpkWo, setQuickSpkWo] = useState<any>(null);
  const [showPrinterGuide, setShowPrinterGuide] = useState(false);
  const quickSpkSheetRef = useRef<HTMLDivElement>(null);

  // Filter & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Manual Delete Confirmation State
  const [woToDelete, setWoToDelete] = useState<any>(null);
  const [deleteLinkedInvoice, setDeleteLinkedInvoice] = useState(true);

  // Quick Add Unit State
  const [showNewUnitForm, setShowNewUnitForm] = useState(false);
  const [newUnitBrand, setNewUnitBrand] = useState('Daikin');
  const [newUnitModel, setNewUnitModel] = useState('');
  const [newUnitPk, setNewUnitPk] = useState('1 PK');
  const [newUnitType, setNewUnitType] = useState('Split Wall');
  const [newUnitLocation, setNewUnitLocation] = useState('Kamar Tamu');

  // Purchasing AC from Store States (Customer buys unit from Coolpro)
  const initialCustId = customers[0]?.id || '';
  const initialCustUnits = units.filter((u: any) => u.customerId === initialCustId);
  const initialDefaultSrv = serviceTypes[0] || { name: 'Cuci AC', defaultFee: 150000, warrantyDays: 30 };
  const initialInstallSrv = serviceTypes.find((s: any) => s.category === 'Instalasi' || s.name.toLowerCase().includes('instalasi')) || { name: 'Instalasi AC Baru', defaultFee: 350000, warrantyDays: 90 };

  const [isBuyingNewUnit, setIsBuyingNewUnit] = useState(initialCustUnits.length === 0);
  const [selectedInventoryUnitId, setSelectedInventoryUnitId] = useState('');
  const [purchasedUnitBrand, setPurchasedUnitBrand] = useState('Daikin');
  const [purchasedUnitModel, setPurchasedUnitModel] = useState('Split Inverter');
  const [purchasedUnitPk, setPurchasedUnitPk] = useState('1 PK');
  const [purchasedUnitType, setPurchasedUnitType] = useState('Split Wall');
  const [purchasedUnitLocation, setPurchasedUnitLocation] = useState('Ruang Tamu');
  const [purchasedUnitSerial, setPurchasedUnitSerial] = useState('');
  const [purchasedUnitCondition, setPurchasedUnitCondition] = useState<'baru' | 'second'>('baru');
  const [purchasedUnitWarrantyDays, setPurchasedUnitWarrantyDays] = useState(365);
  const [purchasedUnitServices, setPurchasedUnitServices] = useState<string[]>([initialInstallSrv.name]);

  // Spare Parts Addition State inside WO Modal
  const [selectedPartIdToAdd, setSelectedPartIdToAdd] = useState(inventory[0]?.id || '');
  const [selectedPartQtyToAdd, setSelectedPartQtyToAdd] = useState(1);
  
  const getServiceWarrantyDays = (srv: any): number => {
    if (srv && srv.warrantyDays !== undefined && srv.warrantyDays !== null && srv.warrantyDays !== '') {
      const parsed = Number(srv.warrantyDays);
      if (!Number.isNaN(parsed) && parsed >= 0) return parsed;
    }
    return 30;
  };

  const [form, setForm] = useState({
    customerId: initialCustId,
    unitId: initialCustUnits[0]?.id || '',
    selectedUnits: initialCustUnits.length > 0 ? [{
      unitId: initialCustUnits[0].id,
      serviceNames: [initialDefaultSrv.name],
      serviceFee: initialDefaultSrv.defaultFee,
      notes: ''
    }] : [] as any[],
    jobTypes: initialCustUnits.length > 0 ? [initialDefaultSrv.name] : [initialInstallSrv.name],
    complaint: initialCustUnits.length === 0 ? 'Pelanggan membeli unit AC baru di Coolpro & meminta jasa instalasi pemasangan.' : '',
    diagnosis: '',
    serviceFee: initialCustUnits.length > 0 ? initialDefaultSrv.defaultFee : initialInstallSrv.defaultFee,
    partsUsed: [] as any[],
    partsFee: 0,
    selectedDiscountIds: [] as string[],
    customDiscountValue: 0,
    discountsApplied: [] as any[],
    discountId: '',
    discountCode: '',
    discountType: 'none',
    discountValue: 0,
    discount: 0,
    status: 'Terjadwal',
    warrantyDays: (initialCustUnits.length > 0 ? getServiceWarrantyDays(initialDefaultSrv) : getServiceWarrantyDays(initialInstallSrv)) as number | string,
    technicianId: technicians.find((t: any) => t.roleType?.includes('Teknisi') || t.specialty === 'cuci' || t.specialty === 'repair')?.id || technicians[0]?.id || '',
    helperId: '',
    scheduleDate: currentToday,
    startTime: '09:00',
    endTime: '11:00',
    adminNotes: ''
  });

  // Calculate live discount details (Support Multiple Discounts)
  const currentSubtotal = (Number(form.serviceFee) || 0) + (Number(form.partsFee) || 0);

  const calculateMultiDiscounts = (
    selectedIds: string[] = form.selectedDiscountIds || [],
    customVal: number = form.customDiscountValue || 0,
    subtotal: number = currentSubtotal
  ) => {
    let appliedList: any[] = [];

    (selectedIds || []).forEach((dId) => {
      if (dId === 'custom') {
        const val = Math.max(0, Number(customVal) || 0);
        if (val > 0) {
          const cut = Math.min(val, subtotal);
          appliedList.push({
            id: 'custom',
            code: 'MANUAL',
            name: 'Diskon Manual Kustom',
            type: 'nominal',
            value: val,
            amount: cut,
            valid: true,
            msg: `Diskon manual senilai ${formatIDR(cut)}`
          });
        }
      } else {
        const d = discounts.find((disc: any) => disc.id === dId);
        if (!d) return;

        if (!d.active) {
          appliedList.push({
            id: d.id,
            code: d.code,
            name: d.name,
            type: d.type,
            value: d.value,
            amount: 0,
            valid: false,
            msg: `Kupon "${d.code}" saat ini berstatus nonaktif`
          });
          return;
        }

        if (d.minSpend > 0 && subtotal < d.minSpend) {
          appliedList.push({
            id: d.id,
            code: d.code,
            name: d.name,
            type: d.type,
            value: d.value,
            amount: 0,
            valid: false,
            msg: `Belum capai min. belanja ${formatIDR(d.minSpend)} (kurang ${formatIDR(d.minSpend - subtotal)})`
          });
          return;
        }

        let cut = 0;
        if (d.type === 'percentage') {
          cut = Math.round(subtotal * (Number(d.value) / 100));
          if (d.maxDiscount && d.maxDiscount > 0) {
            cut = Math.min(cut, d.maxDiscount);
          }
        } else {
          cut = Number(d.value) || 0;
        }

        cut = Math.min(cut, subtotal);
        const reachedMax = d.type === 'percentage' && d.maxDiscount > 0 && cut >= d.maxDiscount;
        appliedList.push({
          id: d.id,
          code: d.code,
          name: d.name,
          type: d.type,
          value: d.value,
          amount: cut,
          valid: true,
          msg: `Kupon ${d.code} aktif! Potongan ${formatIDR(cut)}${reachedMax ? ' (Maksimal tercapai)' : ''}`
        });
      }
    });

    const validDiscounts = appliedList.filter(item => item.valid && item.amount > 0);
    const rawTotal = validDiscounts.reduce((acc, item) => acc + item.amount, 0);
    const totalDiscount = Math.min(subtotal, rawTotal);
    const grandTotal = Math.max(0, subtotal - totalDiscount);

    return {
      appliedList,
      validDiscounts,
      totalDiscount,
      rawTotal,
      grandTotal
    };
  };

  const getDiscountDetails = (dId = form.discountId, dVal = form.discountValue, subtotal = currentSubtotal) => {
    if (!dId) {
      return { amount: 0, msg: 'Tidak ada kupon diskon yang dipilih.' };
    }
    if (dId === 'custom') {
      const val = Math.min(subtotal, Math.max(0, Number(dVal) || 0));
      return { 
        amount: val, 
        msg: val > 0 ? `Diskon kustom manual senilai ${formatIDR(val)} diterapkan.` : 'Masukkan nominal diskon manual.' 
      };
    }
    const d = discounts.find((disc: any) => disc.id === dId);
    if (!d) return { amount: 0, msg: 'Kupon promo tidak ditemukan.' };
    if (!d.active) return { amount: 0, msg: `⚠️ Kupon "${d.code}" saat ini berstatus nonaktif.` };
    if (d.minSpend > 0 && subtotal < d.minSpend) {
      return {
        amount: 0,
        msg: `⚠️ Belum memenuhi minimal transaksi ${formatIDR(d.minSpend)} (kurang ${formatIDR(d.minSpend - subtotal)}).`
      };
    }
    let cut = 0;
    if (d.type === 'percentage') {
      cut = Math.round(subtotal * (Number(d.value) / 100));
      if (d.maxDiscount && d.maxDiscount > 0) {
        cut = Math.min(cut, d.maxDiscount);
      }
    } else {
      cut = Number(d.value) || 0;
    }
    cut = Math.min(cut, subtotal);
    const reachedMax = d.type === 'percentage' && d.maxDiscount > 0 && cut >= d.maxDiscount;
    return {
      amount: cut,
      msg: `✓ Kupon ${d.code} aktif! Potongan ${formatIDR(cut)}${reachedMax ? ' (Maksimal tercapai)' : ''}.`
    };
  };

  const handleToggleDiscount = (dId: string) => {
    const currentSelected = form.selectedDiscountIds || [];
    let updated: string[] = [];

    if (currentSelected.includes(dId)) {
      updated = currentSelected.filter(id => id !== dId);
    } else {
      updated = [...currentSelected, dId];
    }

    const { validDiscounts, totalDiscount } = calculateMultiDiscounts(updated, form.customDiscountValue, currentSubtotal);

    setForm(prev => ({
      ...prev,
      selectedDiscountIds: updated,
      discountsApplied: validDiscounts,
      discount: totalDiscount,
      discountId: updated.join(','),
      discountCode: validDiscounts.map(d => d.code).join(' + '),
      discountValue: totalDiscount,
      discountType: validDiscounts.length > 1 ? 'multi' : (validDiscounts[0]?.type || 'none')
    }));
  };

  const handleCustomDiscountToggle = (enabled: boolean) => {
    let currentSelected = form.selectedDiscountIds || [];
    if (enabled) {
      if (!currentSelected.includes('custom')) {
        currentSelected = [...currentSelected, 'custom'];
      }
    } else {
      currentSelected = currentSelected.filter(id => id !== 'custom');
    }

    const { validDiscounts, totalDiscount } = calculateMultiDiscounts(currentSelected, form.customDiscountValue, currentSubtotal);

    setForm(prev => ({
      ...prev,
      selectedDiscountIds: currentSelected,
      discountsApplied: validDiscounts,
      discount: totalDiscount,
      discountId: currentSelected.join(','),
      discountCode: validDiscounts.map(d => d.code).join(' + '),
      discountValue: totalDiscount,
      discountType: validDiscounts.length > 1 ? 'multi' : (validDiscounts[0]?.type || 'none')
    }));
  };

  const handleCustomDiscountAmountChange = (val: number) => {
    const safeVal = Math.max(0, val);
    let currentSelected = form.selectedDiscountIds || [];
    if (safeVal > 0 && !currentSelected.includes('custom')) {
      currentSelected = [...currentSelected, 'custom'];
    } else if (safeVal === 0 && currentSelected.includes('custom')) {
      currentSelected = currentSelected.filter(id => id !== 'custom');
    }

    const { validDiscounts, totalDiscount } = calculateMultiDiscounts(currentSelected, safeVal, currentSubtotal);

    setForm(prev => ({
      ...prev,
      customDiscountValue: safeVal,
      selectedDiscountIds: currentSelected,
      discountsApplied: validDiscounts,
      discount: totalDiscount,
      discountId: currentSelected.join(','),
      discountCode: validDiscounts.map(d => d.code).join(' + '),
      discountValue: totalDiscount,
      discountType: validDiscounts.length > 1 ? 'multi' : (validDiscounts[0]?.type || 'none')
    }));
  };

  const handleSelectDiscount = (dId: string) => {
    if (!dId) {
      setForm(prev => ({
        ...prev,
        selectedDiscountIds: [],
        discountsApplied: [],
        discountId: '',
        discountCode: '',
        discountType: 'none',
        discountValue: 0,
        discount: 0
      }));
      return;
    }
    handleToggleDiscount(dId);
  };

  const handleCustomDiscountChange = (val: number) => {
    handleCustomDiscountAmountChange(val);
  };

  const handleOpenAdd = (options: any = {}) => {
    setEditWoItem(null);
    const initialService = serviceTypes[0] || { name: 'Cuci AC', defaultFee: 150000, warrantyDays: 30 };
    const defaultCustId = options.customerId || customers[0]?.id || '';
    const custUnits = units.filter((u: any) => u.customerId === defaultCustId);
    const defaultUnit = custUnits.find((unit: any) => unit.id === options.unitId) || custUnits[0];
    const startTime = options.startTime || '09:00';
    const [startHour, startMinute] = startTime.split(':').map(Number);
    const endTimeDate = new Date(2000, 0, 1, startHour || 0, startMinute || 0);
    endTimeDate.setHours(endTimeDate.getHours() + 2);
    const endTime = `${String(endTimeDate.getHours()).padStart(2, '0')}:${String(endTimeDate.getMinutes()).padStart(2, '0')}`;
    const installSrv = serviceTypes.find((s: any) => s.category === 'Instalasi' || s.name.toLowerCase().includes('instalasi')) || { name: 'Instalasi AC Baru', defaultFee: 350000, warrantyDays: 90 };

    if (custUnits.length === 0) {
      setIsBuyingNewUnit(true);
      setPurchasedUnitServices([installSrv.name]);
      const firstAcItem = inventory.find((i: any) => i.category === 'AC Baru' || i.category === 'AC Second');
      let initialPartsUsed: any[] = [];
      let initialPartsFee = 0;
      if (firstAcItem) {
        setSelectedInventoryUnitId(firstAcItem.id);
        const isSec = firstAcItem.category === 'AC Second';
        setPurchasedUnitCondition(isSec ? 'second' : 'baru');
        setPurchasedUnitWarrantyDays(isSec ? 90 : 365);
        if (firstAcItem.name.toLowerCase().includes('daikin')) setPurchasedUnitBrand('Daikin');
        else if (firstAcItem.name.toLowerCase().includes('panasonic')) setPurchasedUnitBrand('Panasonic');
        else if (firstAcItem.name.toLowerCase().includes('sharp')) setPurchasedUnitBrand('Sharp');
        else if (firstAcItem.name.toLowerCase().includes('lg')) setPurchasedUnitBrand('LG');
        setPurchasedUnitModel(firstAcItem.name);
        initialPartsUsed = [{
          partId: firstAcItem.id,
          code: firstAcItem.code,
          name: firstAcItem.name,
          category: firstAcItem.category,
          unit: firstAcItem.unit || 'Unit',
          qty: 1,
          price: Number(firstAcItem.sellPrice) || 0
        }];
        initialPartsFee = Number(firstAcItem.sellPrice) || 0;
      } else {
        setSelectedInventoryUnitId('');
      }

      setForm({
        customerId: defaultCustId,
        unitId: '',
        selectedUnits: [],
        jobTypes: [installSrv.name],
        complaint: 'Pelanggan membeli unit AC baru di Coolpro & meminta instalasi pemasangan baru.',
        diagnosis: '',
        serviceFee: installSrv.defaultFee,
        partsUsed: initialPartsUsed,
        partsFee: initialPartsFee,
        selectedDiscountIds: [],
        customDiscountValue: 0,
        discountsApplied: [],
        discountId: '',
        discountCode: '',
        discountType: 'none',
        discountValue: 0,
        discount: 0,
        status: 'Terjadwal',
        warrantyDays: getServiceWarrantyDays(installSrv),
        technicianId: technicians.find((t: any) => t.roleType?.includes('Teknisi') || t.specialty === 'cuci' || t.specialty === 'repair')?.id || technicians[0]?.id || '',
        helperId: '',
        scheduleDate: options.scheduleDate || currentToday,
        startTime,
        endTime,
        adminNotes: ''
      });
    } else {
      setIsBuyingNewUnit(false);
      setSelectedInventoryUnitId('');
      const initialSelectedUnits = [{
        unitId: defaultUnit.id,
        serviceNames: [initialService.name],
        serviceFee: initialService.defaultFee,
        notes: ''
      }];
      const totalFee = initialSelectedUnits.reduce((acc: number, u: any) => acc + (u.serviceFee || 0), 0) || initialService.defaultFee;

      setForm({
        customerId: defaultCustId,
        unitId: defaultUnit?.id || '',
        selectedUnits: initialSelectedUnits,
        jobTypes: [initialService.name],
        complaint: '',
        diagnosis: '',
        serviceFee: totalFee,
        partsUsed: [],
        partsFee: 0,
        selectedDiscountIds: [],
        customDiscountValue: 0,
        discountsApplied: [],
        discountId: '',
        discountCode: '',
        discountType: 'none',
        discountValue: 0,
        discount: 0,
        status: 'Terjadwal',
        warrantyDays: getServiceWarrantyDays(initialService),
        technicianId: technicians.find((t: any) => t.roleType?.includes('Teknisi') || t.specialty === 'cuci' || t.specialty === 'repair')?.id || technicians[0]?.id || '',
        helperId: '',
        scheduleDate: options.scheduleDate || currentToday,
        startTime,
        endTime,
        adminNotes: ''
      });
    }
    setSelectedPartIdToAdd(inventory[0]?.id || '');
    setSelectedPartQtyToAdd(1);
    setShowNewUnitForm(false);
    setShowModal(true);
  };

  useEffect(() => {
    if (!pendingScheduleCreate) return;
    handleOpenAdd(pendingScheduleCreate);
    onScheduleCreateHandled?.(pendingScheduleCreate.id);
  }, [pendingScheduleCreate?.id]);

  const handleOpenEdit = (wo: any) => {
    setEditWoItem(wo);
    setIsBuyingNewUnit(false);
    setSelectedInventoryUnitId('');
    const custUnits = units.filter((u: any) => u.customerId === wo.customerId);
    let parsedSelectedUnits: any[] = [];
    if (wo.units && Array.isArray(wo.units) && wo.units.length > 0) {
      parsedSelectedUnits = wo.units.map((u: any) => ({
        unitId: u.unitId,
        serviceNames: u.serviceNames && u.serviceNames.length > 0 ? u.serviceNames : (wo.jobTypes || [wo.jobType || 'Cuci AC']),
        serviceFee: u.serviceFee || 0,
        notes: u.notes || ''
      }));
    } else {
      const resolvedUId = wo.unitId || custUnits[0]?.id || '';
      const jTypes = wo.jobTypes && wo.jobTypes.length > 0 ? wo.jobTypes : (wo.jobType ? [wo.jobType] : [serviceTypes[0]?.name || 'Cuci AC']);
      parsedSelectedUnits = [{
        unitId: resolvedUId,
        serviceNames: jTypes,
        serviceFee: wo.serviceFee || 150000,
        notes: ''
      }];
    }

    const allJobs = Array.from(new Set(parsedSelectedUnits.flatMap((u: any) => u.serviceNames)));
    const existingParts = wo.partsUsed && Array.isArray(wo.partsUsed) ? wo.partsUsed : [];
    const pFee = wo.partsFee || existingParts.reduce((acc: number, p: any) => acc + ((Number(p.qty) || 0) * (Number(p.price) || 0)), 0);

    const existingDiscount = Number(wo.discount) || 0;
    let initSelectedDiscountIds: string[] = [];
    let initCustomVal = 0;
    let initDiscountsApplied: any[] = [];

    if (wo.discountsApplied && Array.isArray(wo.discountsApplied) && wo.discountsApplied.length > 0) {
      initDiscountsApplied = wo.discountsApplied;
      initSelectedDiscountIds = wo.discountsApplied.map((d: any) => d.id);
      const customItem = wo.discountsApplied.find((d: any) => d.id === 'custom');
      if (customItem) initCustomVal = Number(customItem.value) || 0;
    } else if (wo.discountId) {
      const ids = String(wo.discountId).split(',').filter(Boolean);
      initSelectedDiscountIds = ids;
      if (ids.includes('custom')) {
        initCustomVal = Number(wo.discountValue) || existingDiscount;
      }
    } else if (existingDiscount > 0) {
      initSelectedDiscountIds = ['custom'];
      initCustomVal = existingDiscount;
    }

    const hasSavedWarranty = wo.warrantyDays !== undefined && wo.warrantyDays !== null && wo.warrantyDays !== '' && !Number.isNaN(Number(wo.warrantyDays));
    let derivedWarranty = 30;
    if (allJobs.length > 0) {
      let maxW: number | null = null;
      allJobs.forEach((name: string) => {
        const match = serviceTypes.find((s: any) => s.name === name);
        const srvD = getServiceWarrantyDays(match);
        if (maxW === null || srvD > maxW) maxW = srvD;
      });
      if (maxW !== null) derivedWarranty = maxW;
    }

    setForm({
      customerId: wo.customerId,
      unitId: parsedSelectedUnits[0]?.unitId || wo.unitId || '',
      selectedUnits: parsedSelectedUnits,
      jobTypes: allJobs.length > 0 ? allJobs : (wo.jobTypes || [wo.jobType || 'Cuci AC']),
      complaint: wo.complaint || '',
      diagnosis: wo.diagnosis || '',
      serviceFee: wo.serviceFee || 150000,
      partsUsed: existingParts,
      partsFee: pFee,
      selectedDiscountIds: initSelectedDiscountIds,
      customDiscountValue: initCustomVal,
      discountsApplied: initDiscountsApplied,
      discountId: initSelectedDiscountIds.join(','),
      discountCode: wo.discountCode || '',
      discountType: wo.discountType || (initSelectedDiscountIds.length > 1 ? 'multi' : 'none'),
      discountValue: wo.discountValue || existingDiscount,
      discount: existingDiscount,
      status: wo.status || 'Terjadwal',
      warrantyDays: hasSavedWarranty ? Number(wo.warrantyDays) : derivedWarranty,
      technicianId: wo.technicianId,
      helperId: wo.helperId || '',
      scheduleDate: wo.scheduleDate || currentToday,
      startTime: wo.startTime || '09:00',
      endTime: wo.endTime || '11:00',
      adminNotes: wo.adminNotes || ''
    });
    setSelectedPartIdToAdd(inventory[0]?.id || '');
    setSelectedPartQtyToAdd(1);
    setShowNewUnitForm(false);
    setShowModal(true);
  };

  useEffect(() => {
    if (!pendingScheduleOpenWO) return;
    const wo = workOrders.find((item: any) =>
      String(item.id) === String(pendingScheduleOpenWO.woId)
      || String(item.woNumber || '') === String(pendingScheduleOpenWO.woId)
    );
    if (!wo) return;
    setSearchTerm(String(wo.woNumber || wo.id));
    setStatusFilter('ALL');
    onScheduleWorkOrderOpenHandled?.(pendingScheduleOpenWO.id);
  }, [pendingScheduleOpenWO?.id, workOrders]);

  const handleAddPartToWo = () => {
    if (!selectedPartIdToAdd) {
      showToast('Pilih suku cadang terlebih dahulu!', 'error');
      return;
    }
    const invItem = inventory.find((item: any) => item.id === selectedPartIdToAdd);
    if (!invItem) {
      showToast('Suku cadang tidak ditemukan dalam inventaris!', 'error');
      return;
    }
    const qty = Number(selectedPartQtyToAdd) || 1;
    if (qty <= 0) {
      showToast('Jumlah suku cadang harus lebih dari 0!', 'error');
      return;
    }

    const existingInForm = form.partsUsed.find((p: any) => p.partId === invItem.id);
    const currentInFormQty = existingInForm ? Number(existingInForm.qty) || 0 : 0;
    const totalRequestedQty = currentInFormQty + qty;

    // Check available stock (in edit mode, consider previously allocated qty in editWoItem)
    const previouslyAllocated = editWoItem?.partsUsed?.find((p: any) => p.partId === invItem.id)?.qty || 0;
    const effectiveStockAvailable = invItem.stock + previouslyAllocated;

    if (totalRequestedQty > effectiveStockAvailable) {
      showToast(`Stok tidak mencukupi! Stok ${invItem.name} yang tersedia saat ini hanya ${invItem.stock} ${invItem.unit}.`, 'error');
      return;
    }

    let updatedPartsUsed: any[] = [];
    if (existingInForm) {
      updatedPartsUsed = form.partsUsed.map((p: any) => {
        if (p.partId === invItem.id) {
          return {
            ...p,
            qty: totalRequestedQty
          };
        }
        return p;
      });
    } else {
      updatedPartsUsed = [
        ...form.partsUsed,
        {
          partId: invItem.id,
          code: invItem.code,
          name: invItem.name,
          category: invItem.category,
          unit: invItem.unit,
          qty: qty,
          price: Number(invItem.sellPrice) || 0
        }
      ];
    }

    const newPartsFee = updatedPartsUsed.reduce((acc: number, p: any) => acc + ((Number(p.qty) || 0) * (Number(p.price) || 0)), 0);

    setForm(prev => ({
      ...prev,
      partsUsed: updatedPartsUsed,
      partsFee: newPartsFee
    }));

    setSelectedPartQtyToAdd(1);
    showToast(`${invItem.name} (${qty} ${invItem.unit}) ditambahkan ke rincian WO!`);
  };

  const handleRemovePartFromWo = (partId: string) => {
    const updatedPartsUsed = form.partsUsed.filter((p: any) => p.partId !== partId);
    const newPartsFee = updatedPartsUsed.reduce((acc: number, p: any) => acc + ((Number(p.qty) || 0) * (Number(p.price) || 0)), 0);

    setForm(prev => ({
      ...prev,
      partsUsed: updatedPartsUsed,
      partsFee: newPartsFee
    }));
  };

  const handleCustomerChangeInForm = (newCustId: string) => {
    const custUnits = units.filter((u: any) => u.customerId === newCustId);
    const initialService = serviceTypes[0] || { name: 'Cuci AC', defaultFee: 150000, warrantyDays: 30 };
    const installSrv = serviceTypes.find((s: any) => s.category === 'Instalasi' || s.name.toLowerCase().includes('instalasi')) || { name: 'Instalasi AC Baru', defaultFee: 350000, warrantyDays: 90 };

    if (custUnits.length === 0) {
      setIsBuyingNewUnit(true);
      setPurchasedUnitServices([installSrv.name]);
      const firstAcItem = inventory.find((i: any) => i.category === 'AC Baru' || i.category === 'AC Second');
      let initialPartsUsed: any[] = [];
      let initialPartsFee = 0;
      if (firstAcItem) {
        setSelectedInventoryUnitId(firstAcItem.id);
        const isSec = firstAcItem.category === 'AC Second';
        setPurchasedUnitCondition(isSec ? 'second' : 'baru');
        setPurchasedUnitWarrantyDays(isSec ? 90 : 365);
        if (firstAcItem.name.toLowerCase().includes('daikin')) setPurchasedUnitBrand('Daikin');
        else if (firstAcItem.name.toLowerCase().includes('panasonic')) setPurchasedUnitBrand('Panasonic');
        else if (firstAcItem.name.toLowerCase().includes('sharp')) setPurchasedUnitBrand('Sharp');
        else if (firstAcItem.name.toLowerCase().includes('lg')) setPurchasedUnitBrand('LG');
        setPurchasedUnitModel(firstAcItem.name);
        initialPartsUsed = [{
          partId: firstAcItem.id,
          code: firstAcItem.code,
          name: firstAcItem.name,
          category: firstAcItem.category,
          unit: firstAcItem.unit || 'Unit',
          qty: 1,
          price: Number(firstAcItem.sellPrice) || 0
        }];
        initialPartsFee = Number(firstAcItem.sellPrice) || 0;
      } else {
        setSelectedInventoryUnitId('');
      }

      setForm(prev => ({
        ...prev,
        customerId: newCustId,
        unitId: '',
        selectedUnits: [],
        jobTypes: [installSrv.name],
        complaint: 'Pelanggan membeli unit AC baru di Coolpro & meminta instalasi pemasangan baru.',
        serviceFee: installSrv.defaultFee,
        partsUsed: initialPartsUsed,
        partsFee: initialPartsFee,
        warrantyDays: getServiceWarrantyDays(installSrv)
      }));
    } else {
      setIsBuyingNewUnit(false);
      setSelectedInventoryUnitId('');
      const newSelectedUnits = [{
        unitId: custUnits[0].id,
        serviceNames: [initialService.name],
        serviceFee: initialService.defaultFee,
        notes: ''
      }];
      const totalFee = newSelectedUnits.reduce((acc: number, u: any) => acc + (u.serviceFee || 0), 0);

      // Remove any AC unit item from partsUsed if switching to existing unit
      const nonAcParts = form.partsUsed.filter((p: any) => p.category !== 'AC Baru' && p.category !== 'AC Second');
      const nonAcFee = nonAcParts.reduce((acc: number, p: any) => acc + ((Number(p.qty) || 0) * (Number(p.price) || 0)), 0);

      setForm(prev => ({
        ...prev,
        customerId: newCustId,
        unitId: custUnits[0]?.id || '',
        selectedUnits: newSelectedUnits,
        jobTypes: [initialService.name],
        serviceFee: totalFee > 0 ? totalFee : initialService.defaultFee,
        partsUsed: nonAcParts,
        partsFee: nonAcFee,
        warrantyDays: getServiceWarrantyDays(initialService)
      }));
    }
  };

  const handleSelectInventoryUnit = (itemId: string) => {
    setSelectedInventoryUnitId(itemId);
    if (!itemId) {
      // Remove AC unit from partsUsed
      const updatedParts = form.partsUsed.filter((p: any) => p.category !== 'AC Baru' && p.category !== 'AC Second');
      const newFee = updatedParts.reduce((acc: number, p: any) => acc + ((Number(p.qty) || 0) * (Number(p.price) || 0)), 0);
      setForm(prev => ({ ...prev, partsUsed: updatedParts, partsFee: newFee }));
      return;
    }
    const invItem = inventory.find((i: any) => i.id === itemId);
    if (!invItem) return;

    const isSecond = invItem.category === 'AC Second';
    setPurchasedUnitCondition(isSecond ? 'second' : 'baru');
    setPurchasedUnitWarrantyDays(isSecond ? 90 : 365);
    setPurchasedUnitModel(invItem.name);

    if (invItem.name.toLowerCase().includes('daikin')) setPurchasedUnitBrand('Daikin');
    else if (invItem.name.toLowerCase().includes('panasonic')) setPurchasedUnitBrand('Panasonic');
    else if (invItem.name.toLowerCase().includes('sharp')) setPurchasedUnitBrand('Sharp');
    else if (invItem.name.toLowerCase().includes('lg')) setPurchasedUnitBrand('LG');
    else if (invItem.name.toLowerCase().includes('gree')) setPurchasedUnitBrand('Gree');

    if (invItem.name.toLowerCase().includes('0.5 pk') || invItem.name.toLowerCase().includes('1/2 pk')) setPurchasedUnitPk('0.5 PK');
    else if (invItem.name.toLowerCase().includes('0.75 pk') || invItem.name.toLowerCase().includes('3/4 pk')) setPurchasedUnitPk('0.75 PK');
    else if (invItem.name.toLowerCase().includes('1.5 pk')) setPurchasedUnitPk('1.5 PK');
    else if (invItem.name.toLowerCase().includes('2 pk')) setPurchasedUnitPk('2 PK');
    else if (invItem.name.toLowerCase().includes('1 pk')) setPurchasedUnitPk('1 PK');

    // Replace or add AC unit in partsUsed
    const withoutAc = form.partsUsed.filter((p: any) => p.category !== 'AC Baru' && p.category !== 'AC Second');
    const updatedPartsUsed = [
      ...withoutAc,
      {
        partId: invItem.id,
        code: invItem.code,
        name: invItem.name,
        category: invItem.category,
        unit: invItem.unit || 'Unit',
        qty: 1,
        price: Number(invItem.sellPrice) || 0
      }
    ];
    const newPartsFee = updatedPartsUsed.reduce((acc: number, p: any) => acc + ((Number(p.qty) || 0) * (Number(p.price) || 0)), 0);

    setForm(prev => ({
      ...prev,
      partsUsed: updatedPartsUsed,
      partsFee: newPartsFee
    }));
    showToast(`${invItem.name} dipilih! Otomatis masuk ke rincian invoice & stok suku cadang.`);
  };

  const syncFormTotals = (
    selectedUnitsList: any[],
    buyingNewMode: boolean,
    purchasedServicesList: string[]
  ) => {
    const existingFee = selectedUnitsList.reduce((acc: number, u: any) => acc + (Number(u.serviceFee) || 0), 0);
    let purchasedFee = 0;
    if (buyingNewMode) {
      purchasedServicesList.forEach(sName => {
        const sObj = serviceTypes.find((s: any) => s.name === sName);
        purchasedFee += (sObj?.defaultFee || 350000);
      });
    }
    const combinedFee = existingFee + purchasedFee;
    const allJobs = Array.from(
      new Set([
        ...(buyingNewMode ? purchasedServicesList : []),
        ...selectedUnitsList.flatMap((u: any) => u.serviceNames || [])
      ])
    );
    let maxWarranty: number | null = null;
    allJobs.forEach((name: string) => {
      const match = serviceTypes.find((s: any) => s.name === name);
      const srvDays = getServiceWarrantyDays(match);
      if (maxWarranty === null || srvDays > maxWarranty) {
        maxWarranty = srvDays;
      }
    });
    return { combinedFee, allJobs, maxWarranty: maxWarranty !== null ? maxWarranty : 0 };
  };

  const handleSwitchUnitMode = (buyingNew: boolean) => {
    if (buyingNew) {
      const installSrv = serviceTypes.find((s: any) => s.category === 'Instalasi' || s.name.toLowerCase().includes('instalasi')) || { name: 'Instalasi AC Baru', defaultFee: 350000 };
      const nextServices = purchasedUnitServices.length > 0 ? purchasedUnitServices : [installSrv.name];
      if (purchasedUnitServices.length === 0) {
        setPurchasedUnitServices(nextServices);
      }
      setIsBuyingNewUnit(true);
      const { combinedFee, allJobs, maxWarranty } = syncFormTotals(form.selectedUnits, true, nextServices);
      setForm(prev => ({
        ...prev,
        jobTypes: allJobs,
        serviceFee: combinedFee,
        warrantyDays: maxWarranty
      }));
    } else {
      setIsBuyingNewUnit(false);
      // Remove auto-added AC unit from partsUsed if user switches back to registered units only
      const nonAcParts = form.partsUsed.filter((p: any) => p.category !== 'AC Baru' && p.category !== 'AC Second');
      const nonAcFee = nonAcParts.reduce((acc: number, p: any) => acc + ((Number(p.qty) || 0) * (Number(p.price) || 0)), 0);
      setSelectedInventoryUnitId('');
      const { combinedFee, allJobs, maxWarranty } = syncFormTotals(form.selectedUnits, false, purchasedUnitServices);
      setForm(prev => ({
        ...prev,
        jobTypes: allJobs,
        serviceFee: combinedFee,
        partsUsed: nonAcParts,
        partsFee: nonAcFee,
        warrantyDays: maxWarranty
      }));
    }
  };

  const handleClearRegisteredUnitsChecklist = () => {
    const { combinedFee, allJobs, maxWarranty } = syncFormTotals([], isBuyingNewUnit, purchasedUnitServices);
    setForm(prev => ({
      ...prev,
      unitId: '',
      selectedUnits: [],
      jobTypes: allJobs,
      serviceFee: combinedFee,
      warrantyDays: maxWarranty
    }));
    showToast('Checklist & layanan unit yang sudah terdaftar berhasil dikosongkan.', 'info');
  };

  const handleTogglePurchasedUnitService = (srvName: string) => {
    let updated = [...purchasedUnitServices];
    if (updated.includes(srvName)) {
      if (updated.length === 1 && form.selectedUnits.length === 0) {
        showToast('Pilih minimal 1 jasa layanan untuk unit AC yang dibeli!', 'error');
        return;
      }
      updated = updated.filter(s => s !== srvName);
    } else {
      updated.push(srvName);
    }
    setPurchasedUnitServices(updated);

    const { combinedFee, allJobs, maxWarranty } = syncFormTotals(form.selectedUnits, true, updated);
    setForm(prev => ({
      ...prev,
      jobTypes: allJobs,
      serviceFee: combinedFee,
      warrantyDays: maxWarranty
    }));
  };

  const handleToggleUnitSelection = (unitId: string) => {
    const isCurrentlySelected = form.selectedUnits.some((su: any) => su.unitId === unitId);
    let updatedSelectedUnits = [...form.selectedUnits];

    if (isCurrentlySelected) {
      updatedSelectedUnits = updatedSelectedUnits.filter((su: any) => su.unitId !== unitId);
    } else {
      const defaultSrv = serviceTypes[0] || { name: 'Cuci AC', defaultFee: 150000, warrantyDays: 30 };
      updatedSelectedUnits.push({
        unitId,
        serviceNames: [defaultSrv.name],
        serviceFee: defaultSrv.defaultFee,
        notes: ''
      });
    }

    const { combinedFee, allJobs, maxWarranty } = syncFormTotals(updatedSelectedUnits, isBuyingNewUnit, purchasedUnitServices);

    setForm(prev => ({
      ...prev,
      unitId: updatedSelectedUnits[0]?.unitId || '',
      selectedUnits: updatedSelectedUnits,
      jobTypes: allJobs,
      serviceFee: combinedFee,
      warrantyDays: maxWarranty
    }));
  };

  const handleToggleServiceForUnit = (unitId: string, srvName: string) => {
    const unitIndex = form.selectedUnits.findIndex((su: any) => su.unitId === unitId);
    if (unitIndex === -1) return;

    const unitItem = form.selectedUnits[unitIndex];
    let updatedServices = [...unitItem.serviceNames];

    if (updatedServices.includes(srvName)) {
      updatedServices = updatedServices.filter((s: string) => s !== srvName);
    } else {
      updatedServices.push(srvName);
    }

    let updatedSelectedUnits = [...form.selectedUnits];
    if (updatedServices.length === 0) {
      // Unchecking the last service clears & unchecks this registered unit
      updatedSelectedUnits = updatedSelectedUnits.filter((su: any) => su.unitId !== unitId);
    } else {
      let unitFee = 0;
      updatedServices.forEach((sName: string) => {
        const sObj = serviceTypes.find((s: any) => s.name === sName);
        if (sObj) unitFee += sObj.defaultFee;
      });
      updatedSelectedUnits[unitIndex] = {
        ...unitItem,
        serviceNames: updatedServices,
        serviceFee: unitFee
      };
    }

    const { combinedFee, allJobs, maxWarranty } = syncFormTotals(updatedSelectedUnits, isBuyingNewUnit, purchasedUnitServices);

    setForm(prev => ({
      ...prev,
      unitId: updatedSelectedUnits[0]?.unitId || '',
      selectedUnits: updatedSelectedUnits,
      jobTypes: allJobs,
      serviceFee: combinedFee,
      warrantyDays: maxWarranty
    }));
  };

  const handleUpdateUnitNotes = (unitId: string, notes: string) => {
    setForm(prev => ({
      ...prev,
      selectedUnits: prev.selectedUnits.map((su: any) => su.unitId === unitId ? { ...su, notes } : su)
    }));
  };

  const handleAddNewUnitToCustomer = () => {
    if (!newUnitBrand.trim()) {
      showToast('Masukkan merek AC terlebih dahulu!', 'error');
      return;
    }
    const newUnitId = generateUniqueTimestampId(units, 'UNIT', 6);
    const newUnitObj = {
      id: newUnitId,
      customerId: form.customerId,
      brand: newUnitBrand.trim(),
      model: newUnitModel.trim() || 'Standard',
      type: newUnitType || 'Split Wall',
      pk: newUnitPk || '1 PK',
      serialNo: `SN-${Date.now().toString().slice(-6)}`,
      location: newUnitLocation.trim() || 'Ruangan',
      installDate: currentToday,
      warrantyStatus: 'Aktif',
      warrantyExpiry: '2028-01-01',
      notes: 'Ditambahkan via Work Order'
    };

    if (setUnits) {
      setUnits((prev: any[]) => {
        const updated = [...prev, newUnitObj];
        try {
        } catch (e) {}
        return updated;
      });
    }

    const defaultSrv = serviceTypes[0] || { name: 'Cuci AC', defaultFee: 150000, warrantyDays: 30 };
    const updatedSelectedUnits = [
      ...form.selectedUnits,
      {
        unitId: newUnitId,
        serviceNames: [defaultSrv.name],
        serviceFee: defaultSrv.defaultFee,
        notes: ''
      }
    ];

    const { combinedFee, allJobs, maxWarranty } = syncFormTotals(
      updatedSelectedUnits,
      isBuyingNewUnit,
      purchasedUnitServices
    );

    setForm(prev => ({
      ...prev,
      unitId: updatedSelectedUnits[0]?.unitId || '',
      selectedUnits: updatedSelectedUnits,
      jobTypes: allJobs,
      serviceFee: combinedFee,
      warrantyDays: maxWarranty
    }));

    setShowNewUnitForm(false);
    setNewUnitBrand('Daikin');
    setNewUnitModel('');
    setNewUnitLocation('Kamar Tamu');
    showToast(`Unit AC ${newUnitObj.brand} (${newUnitObj.location}) berhasil didaftarkan dan dipilih!`);
  };

  const handleSaveWO = async (e: React.FormEvent) => {
    e.preventDefault();

    if ((!form.selectedUnits || form.selectedUnits.length === 0) && !isBuyingNewUnit) {
      showToast('Pilih minimal 1 Unit AC pelanggan atau aktifkan opsi Pembelian Unit AC di Kita!', 'error');
      return;
    }

    let effectiveSelectedUnits = [...form.selectedUnits];
    let primaryUnitId = form.selectedUnits[0]?.unitId || form.unitId || '';
    let pendingNewPurchasedUnitObj: any = null;

    // Prepare newly purchased unit details if buying new unit from Coolpro
    if (isBuyingNewUnit) {
      const newUnitId = generateUniqueTimestampId(units, 'UNIT', 6);
      const chosenInvUnit = inventory.find((i: any) => i.id === selectedInventoryUnitId);
      const isSecond = purchasedUnitCondition === 'second' || chosenInvUnit?.category === 'AC Second';
      const effectiveWarrantyDays = isSecond ? 90 : (purchasedUnitWarrantyDays || 365);
      
      const expDate = new Date();
      expDate.setDate(expDate.getDate() + effectiveWarrantyDays);
      const warrantyExpStr = expDate.toISOString().split('T')[0];

      pendingNewPurchasedUnitObj = {
        id: newUnitId,
        customerId: form.customerId,
        brand: purchasedUnitBrand.trim() || (chosenInvUnit ? chosenInvUnit.name.split(' ')[2] : 'Daikin'),
        model: purchasedUnitModel.trim() || (chosenInvUnit ? chosenInvUnit.name : 'Split Wall Inverter'),
        type: purchasedUnitType || 'Split Wall',
        pk: purchasedUnitPk || '1 PK',
        serialNo: purchasedUnitSerial.trim() || `SN-CP-${Date.now().toString().slice(-6)}`,
        location: purchasedUnitLocation.trim() || 'Ruangan',
        installDate: form.scheduleDate || currentToday,
        warrantyStatus: 'Aktif',
        warrantyExpiry: warrantyExpStr,
        isPurchasedFromStore: true,
        purchaseSource: 'Beli di Coolpro AC',
        purchaseCategory: isSecond ? 'AC Second' : 'AC Baru',
        inventoryItemId: selectedInventoryUnitId || '',
        status: 'Aktif',
        notes: `Dibeli di Coolpro AC (${chosenInvUnit ? chosenInvUnit.name : purchasedUnitBrand}) - Pemasangan & Garansi Resmi.`
      };

      let purchasedSrvFee = 0;
      purchasedUnitServices.forEach(sName => {
        const sObj = serviceTypes.find((s: any) => s.name === sName);
        purchasedSrvFee += (sObj?.defaultFee || 350000);
      });

      const purchasedUnitItem = {
        unitId: newUnitId,
        serviceNames: purchasedUnitServices.length > 0 ? purchasedUnitServices : ['Instalasi AC Baru'],
        serviceFee: purchasedSrvFee > 0 ? purchasedSrvFee : 350000,
        notes: `Pembelian Unit AC ${isSecond ? 'Second' : 'Baru'} di Coolpro AC & Pemasangan`
      };

      effectiveSelectedUnits = [purchasedUnitItem, ...effectiveSelectedUnits];
      primaryUnitId = newUnitId;
    }

    const tech = technicians.find((t: any) => t.id === form.technicianId);
    const allServices = Array.from(new Set(effectiveSelectedUnits.flatMap((u: any) => u.serviceNames)));
    const hasRepair = allServices.some((j: string) => j.toLowerCase().includes('perbaikan') || j.toLowerCase().includes('repair') || j.toLowerCase().includes('instalasi') || j.toLowerCase().includes('bongkar'));
    if (tech && (tech.roleType?.includes('Cuci') || tech.specialty === 'cuci') && hasRepair) {
      showToast(`Aturan Spesialisasi Dilanggar: Teknisi ${tech.name} adalah Teknisi Spesialis Cuci dan hanya boleh ditugaskan untuk layanan Cuci AC / Perawatan Berkala!`, 'error');
      return;
    }

    const excludeId = editWoItem ? editWoItem.id : null;
    const conflict = checkScheduleConflict(form.technicianId, form.scheduleDate, form.startTime, form.endTime, excludeId);
    if (conflict) {
      showToast(`Jadwal Bentrok: Teknisi ${tech?.name} sudah memiliki tugas pada jam yang sama (${conflict.startTime} - ${conflict.endTime})!`, 'error');
      return;
    }

    // All validations passed: register the newly purchased AC unit into customer's unit database
    if (pendingNewPurchasedUnitObj && setUnits) {
      setUnits((prev: any[]) => {
        const updated = [...prev, pendingNewPurchasedUnitObj];
        try {
        } catch (e) {}
        return updated;
      });
    }

    const totalSrvFee = effectiveSelectedUnits.reduce((acc: number, u: any) => acc + (Number(u.serviceFee) || 0), 0);
    const finalPartsFee = form.partsUsed.reduce((acc: number, p: any) => acc + ((Number(p.qty) || 0) * (Number(p.price) || 0)), 0);
    const subtotalCost = totalSrvFee + finalPartsFee;

    // Calculate applied discounts (supports single, multiple coupons, and custom manual discounts)
    const multiDiscResult = calculateMultiDiscounts(
      form.selectedDiscountIds || [],
      form.customDiscountValue || 0,
      subtotalCost
    );
    const finalDiscountToApply = multiDiscResult.totalDiscount;
    const finalTotalCost = multiDiscResult.grandTotal;
    const finalDiscountsApplied = multiDiscResult.validDiscounts;
    const finalDiscountCode = finalDiscountsApplied.map(d => d.code).join(' + ') || form.discountCode || '';

    // Deduct / synchronize stock with inventory
    if (setInventory) {
      setInventory((prevInv: any[]) => {
        const oldParts = editWoItem?.partsUsed || [];
        const newParts = form.partsUsed || [];
        const updated = prevInv.map(invItem => {
          const oldUsed = oldParts.find((p: any) => p.partId === invItem.id || p.code === invItem.code);
          const newUsed = newParts.find((p: any) => p.partId === invItem.id || p.code === invItem.code);
          const oldQty = oldUsed ? Number(oldUsed.qty) || 0 : 0;
          const newQty = newUsed ? Number(newUsed.qty) || 0 : 0;
          const stockDiff = oldQty - newQty;
          return {
            ...invItem,
            stock: Math.max(0, invItem.stock + stockDiff)
          };
        });
        try {
        } catch (e) {}
        return updated;
      });
    }

    const resolvedWarrantyToSave =
      form.warrantyDays !== '' &&
      form.warrantyDays !== undefined &&
      form.warrantyDays !== null &&
      !Number.isNaN(Number(form.warrantyDays))
        ? Math.max(0, Number(form.warrantyDays))
        : syncFormTotals(effectiveSelectedUnits, isBuyingNewUnit, purchasedUnitServices).maxWarranty;

    if (editWoItem) {
      const targetStatus = form.status || editWoItem.status || 'Terjadwal';
      const updatedWoItem = {
        ...editWoItem,
        ...form,
        unitId: primaryUnitId,
        units: effectiveSelectedUnits,
        jobTypes: allServices,
        jobType: allServices.join(', '),
        serviceFee: totalSrvFee,
        partsUsed: form.partsUsed,
        partsFee: finalPartsFee,
        selectedDiscountIds: form.selectedDiscountIds || [],
        customDiscountValue: form.customDiscountValue || 0,
        discountsApplied: finalDiscountsApplied,
        discount: finalDiscountToApply,
        discountId: (form.selectedDiscountIds || []).join(','),
        discountCode: finalDiscountCode,
        discountType: finalDiscountsApplied.length > 1 ? 'multi' : (finalDiscountsApplied[0]?.type || 'none'),
        discountValue: finalDiscountsApplied.length === 1 ? finalDiscountsApplied[0].value : finalDiscountToApply,
        totalCost: finalTotalCost,
        status: targetStatus,
        warrantyDays: resolvedWarrantyToSave
      };

      const updatedWos = workOrders.map((w: any) => {
        if (w.id === editWoItem.id) {
          return updatedWoItem;
        }
        return w;
      });
      setWorkOrders(updatedWos);
      try {
      } catch (e) {}

      // If status is 'Selesai', automatically create or update the official invoice!
      if (targetStatus === 'Selesai') {
        const updatedInvs = syncInvoiceForCompletedWo(updatedWoItem, invoices, currentToday);
        if (setInvoices) {
          setInvoices(updatedInvs);
        }
      }

      setShowModal(false);
      showToast(targetStatus === 'Selesai' 
        ? `Work Order berhasil disimpan sebagai Selesai! Invoice resmi INV-2026-${editWoItem.id.replace('WO-', '')} otomatis diterbitkan dan tersimpan.` 
        : 'Work Order berhasil diperbarui dengan rincian unit, suku cadang & multi-diskon!'
      );
    } else {
      const rawDate = (form.scheduleDate || currentToday).replace(/-/g, '');
      const targetStatus = form.status || 'Terjadwal';
      const newWo = {
        id: generateNextWoId(workOrders, rawDate),
        orderDate: currentToday,
        ...form,
        unitId: primaryUnitId,
        units: effectiveSelectedUnits,
        jobTypes: allServices,
        jobType: allServices.join(', '),
        serviceFee: totalSrvFee,
        partsUsed: form.partsUsed,
        partsFee: finalPartsFee,
        selectedDiscountIds: form.selectedDiscountIds || [],
        customDiscountValue: form.customDiscountValue || 0,
        discountsApplied: finalDiscountsApplied,
        discount: finalDiscountToApply,
        discountId: (form.selectedDiscountIds || []).join(','),
        discountCode: finalDiscountCode,
        discountType: finalDiscountsApplied.length > 1 ? 'multi' : (finalDiscountsApplied[0]?.type || 'none'),
        discountValue: finalDiscountsApplied.length === 1 ? finalDiscountsApplied[0].value : finalDiscountToApply,
        totalCost: finalTotalCost,
        status: targetStatus,
        isNewUnitPurchase: isBuyingNewUnit,
        purchasedUnitId: isBuyingNewUnit ? primaryUnitId : undefined,
        rating: 0,
        customerReview: '',
        warrantyDays: resolvedWarrantyToSave,
        warrantyUsed: false,
        statusHistory: [{ status: targetStatus, time: new Date().toLocaleString() }]
      };
      const updatedWos = [newWo, ...workOrders];
      setWorkOrders(updatedWos);
      let firebaseSaveSucceeded = true;
      let firebaseSaveError = '';
      try {
        await saveWorkOrdersToCloud(updatedWos);
      } catch (error) {
        firebaseSaveSucceeded = false;
        console.error('Gagal menyimpan Work Order ke Firebase:', error);
        firebaseSaveError = error instanceof Error ? error.message : String(error);
      }

      // If status is 'Selesai', automatically create official invoice!
      if (targetStatus === 'Selesai') {
        const updatedInvs = syncInvoiceForCompletedWo(newWo, invoices, currentToday);
        if (setInvoices) {
          setInvoices(updatedInvs);
        }
      }

      setShowModal(false);
      showToast(firebaseSaveSucceeded
        ? targetStatus === 'Selesai'
          ? `Work Order berhasil dibuat & berstatus Selesai!${isBuyingNewUnit ? ' Unit AC baru otomatis ditambahkan ke daftar unit pelanggan &' : ''} Invoice resmi otomatis diterbitkan.`
          : isBuyingNewUnit
            ? `Work Order berhasil dibuat! Unit AC baru otomatis ditambahkan ke daftar unit AC milik pelanggan.`
            : `Work Order berhasil dibuat! Multi-diskon tersimpan & data aman di sistem.`
        : `WO tersimpan di perangkat, tetapi gagal disimpan ke Firebase: ${firebaseSaveError}`,
        firebaseSaveSucceeded ? 'success' : 'error'
      );
    }
  };

  const handleQuickCompleteWo = (wo: any) => {
    const updatedWo = {
      ...wo,
      status: 'Selesai',
      statusHistory: [...(wo.statusHistory || []), { status: 'Selesai', time: new Date().toLocaleString() }]
    };
    const updatedWos = workOrders.map((w: any) => w.id === wo.id ? updatedWo : w);
    setWorkOrders(updatedWos);
    try {
    } catch (e) {}

    const updatedInvs = syncInvoiceForCompletedWo(updatedWo, invoices, currentToday);
    if (setInvoices) {
      setInvoices(updatedInvs);
    }
    showToast(`Work Order ${wo.id} berhasil diselesaikan! Invoice resmi INV-2026-${wo.id.replace('WO-', '')} otomatis dibuat & tersimpan.`);
  };

  const handleOpenWaModalAndMarkRead = (wo: any) => {
    if (wo.onSiteRequestNotes && !wo.onSiteRequestRead) {
      setWorkOrders(workOrders.map((w: any) => w.id === wo.id ? { ...w, onSiteRequestRead: true } : w));
    }
    openWaModal(wo);
  };

  const handleApproveCustomerAndTech = (wo: any) => {
    setWorkOrders(workOrders.map((w: any) => {
      if (w.id === wo.id) {
        return {
          ...w,
          status: 'Disetujui Pelanggan',
          customerApproved: true,
          adminApprovedForTech: true,
          onSiteRequestRead: true,
          statusHistory: [...(w.statusHistory || []), { status: 'Disetujui Pelanggan & Disetujui Admin untuk Teknisi', time: new Date().toLocaleString() }]
        };
      }
      return w;
    }));
    showToast(`Persetujuan dicatat! Teknisi kini mendapat notifikasi hijau untuk mulai perbaikan dan notifikasi merah permintaan hilang.`);
  };

  const liveActiveWoForWa = useMemo(
    () => (activeWoForWa ? (workOrders.find((w: any) => w.id === activeWoForWa.id) || activeWoForWa) : null),
    [workOrders, activeWoForWa]
  );

  const woBankPaymentOptions = useMemo(
    () => buildBankPaymentOptions(companySettings),
    [companySettings]
  );

  const handleChangeWoWaPaymentMethod = (woId: string, newMethod: string) => {
    const linkedInv = invoices.find((inv: any) => inv.woId === woId);
    if (linkedInv && setInvoices) {
      const updatedInvs = invoices.map((inv: any) => inv.id === linkedInv.id ? { ...inv, paymentMethod: newMethod } : inv);
      setInvoices(updatedInvs);
      try {
      } catch (e) {}
    }
    const updatedWos = workOrders.map((w: any) => w.id === woId ? { ...w, paymentMethod: newMethod } : w);
    setWorkOrders(updatedWos);
    try {
    } catch (e) {}
    if (activeWoForWa?.id === woId) {
      setActiveWoForWa({ ...activeWoForWa, paymentMethod: newMethod });
    }
    showToast(`Metode pembayaran diubah ke: ${newMethod}`);
  };

  const openWaModal = (wo: any) => {
    setActiveWoForWa(wo);
    const hasRepairOrParts = (wo.jobTypes && wo.jobTypes.some((j: string) => j.includes('Repair'))) || wo.partsFee > 0 || wo.onSiteRequestNotes;
    const defaultTmp = hasRepairOrParts ? (whatsappTemplates.find((t: any) => t.id === 'TMP-03')?.id || whatsappTemplates[0]?.id) : (whatsappTemplates.find((t: any) => t.id === 'TMP-04')?.id || whatsappTemplates[0]?.id);
    setSelectedTemplateId(defaultTmp);
    setShowWaModal(true);
  };

  const buildWoWaMessage = (wo: any, tmp: any) => {
    if (!wo || !tmp) return '';
    const cust = customers.find((c: any) => c.id === wo.customerId);
    const unit = units.find((u: any) => u.id === wo.unitId);
    const tech = technicians.find((t: any) => t.id === wo.technicianId);
    const linkedInv = invoices.find((inv: any) => inv.woId === wo.id);

    const sparepartName = wo.partsUsed?.map((p: any) => `${p.name} (x${p.qty})`).join(', ') || 'Belum ada sparepart';
    const sparepartFeeStr = formatIDR(wo.partsFee || 0);
    const serviceFeeStr = formatIDR(wo.serviceFee || 0);
    const totalCostStr = formatIDR(linkedInv?.total ?? wo.totalCost ?? 0);
    const fieldNotes = wo.onSiteRequestNotes || wo.diagnosis || 'Pemeriksaan standar on-site.';
    const hasMultiUnits = wo.units && wo.units.length > 1;
    const unitNamesStr = hasMultiUnits
      ? `${wo.units.length} Unit: ` + wo.units.map((ui: any) => {
          const u = units.find((x: any) => x.id === ui.unitId);
          return `${u ? u.brand : 'AC'} (${u?.location || u?.pk || 'Unit'})`;
        }).join(', ')
      : (unit ? `${unit.brand} (${unit.model || unit.pk || 'Unit AC'})` : 'Unit AC');

    const jobTypesStr = hasMultiUnits
      ? wo.units.map((ui: any) => {
          const u = units.find((x: any) => x.id === ui.unitId);
          return `${u ? u.brand : 'AC'}: ${ui.serviceNames?.join(', ') || 'Servis'}`;
        }).join('; ')
      : (wo.jobTypes ? wo.jobTypes.join(', ') : (wo.jobType || ''));

    const invoiceNum = linkedInv?.id || `INV-2026-${wo.id.replace('WO-', '')}`;
    const invoiceStatus = linkedInv?.status || (wo.status === 'Selesai' ? 'Lunas / Tagihan Selesai' : 'Menunggu Pembayaran');
    const paymentMethod = linkedInv?.paymentMethod || wo.paymentMethod || '';

    const rawMessage = tmp.content
      .replace(/\[NAMA_PELANGGAN\]/g, cust?.name || '')
      .replace(/\[JENIS_JASA\]/g, jobTypesStr)
      .replace(/\[MEREK_UNIT\]/g, unitNamesStr)
      .replace(/\[LOKASI_UNIT\]/g, hasMultiUnits ? `${wo.units.length} Lokasi Unit Pelanggan` : (unit?.location || ''))
      .replace(/\[TANGGAL\]/g, wo.scheduleDate || '')
      .replace(/\[JAM_MULAI\]/g, wo.startTime || '')
      .replace(/\[NAMA_TEKNISI\]/g, tech?.name || '')
      .replace(/\[ALAMAT_PELANGGAN\]/g, cust?.address || '')
      .replace(/\[CATATAN_LAPANGAN\]/g, fieldNotes)
      .replace(/\[BIAYA_JASA\]/g, serviceFeeStr)
      .replace(/\[NAMA_SPAREPART\]/g, sparepartName)
      .replace(/\[BIAYA_SPAREPART\]/g, sparepartFeeStr)
      .replace(/\[TOTAL_BIAYA\]/g, totalCostStr)
      .replace(/\[DISKON\]/g, wo.discount > 0 ? (wo.discountsApplied?.length > 1 ? `${formatIDR(wo.discount)} (${wo.discountsApplied.map((d: any) => d.code).join(' + ')})` : formatIDR(wo.discount)) : 'Rp 0')
      .replace(/\[POTONGAN_DISKON\]/g, wo.discount > 0 ? formatIDR(wo.discount) : 'Rp 0')
      .replace(/\[NOMOR_INVOICE\]/g, invoiceNum)
      .replace(/\[STATUS_INVOICE\]/g, invoiceStatus);

    const isBillingTemplate = tmp.id === 'TMP-03' || tmp.id === 'TMP-04' || /invoice|tagihan|pembayaran|bayar/i.test(`${tmp.title} ${tmp.content}`);
    return applyPaymentTemplateVars(rawMessage, paymentMethod, companySettings, { ensurePaymentInfo: isBillingTemplate });
  };

  const sendWaMessage = () => {
    const targetWo = liveActiveWoForWa;
    if (!targetWo) return;
    const cust = customers.find((c: any) => c.id === targetWo.customerId);
    const tmp = whatsappTemplates.find((t: any) => t.id === selectedTemplateId);

    if (!cust || !tmp) return;

    const message = buildWoWaMessage(targetWo, tmp);
    const phoneNum = formatWhatsAppNumber(cust.whatsapp || cust.phone);
    const waUrl = `https://wa.me/${phoneNum}?text=${encodeURIComponent(message)}`;
    window.open(waUrl, '_blank');
    setShowWaModal(false);
    showToast('Admin membuka WhatsApp untuk mengirim pesan / invoice fisik ke pelanggan...');
  };

  // --- DELETE WO BY ADMIN LOGIC ---
  const handleRequestDelete = (wo: any) => {
    setWoToDelete(wo);
    setDeleteLinkedInvoice(true);
  };

  const executeDeleteWo = () => {
    if (!woToDelete) return;
    const targetId = woToDelete.id;

    // Restore spare parts stock to inventory if any were used
    if (woToDelete.partsUsed && Array.isArray(woToDelete.partsUsed) && woToDelete.partsUsed.length > 0 && setInventory) {
      setInventory((prevInv: any[]) => {
        const updated = prevInv.map(invItem => {
          const used = woToDelete.partsUsed.find((p: any) => p.partId === invItem.id || p.code === invItem.code);
          if (used) {
            return {
              ...invItem,
              stock: invItem.stock + (Number(used.qty) || 0)
            };
          }
          return invItem;
        });
        try {
        } catch (e) {}
        return updated;
      });
    }

    // Filter out WO from workOrders state
    setWorkOrders((prev: any[]) => prev.filter(w => w.id !== targetId));

    // Also delete linked invoice if opted in
    if (deleteLinkedInvoice && setInvoices) {
      setInvoices((prev: any[]) => prev.filter(inv => inv.woId !== targetId));
    }

    showToast(`Work Order ${targetId} berhasil dihapus dan stok suku cadang dikembalikan.`, 'info');
    setWoToDelete(null);
  };

  // O(1) Lookup Maps & Memoized Lists for zero-lag rendering
  const customersMap = useMemo(() => {
    const map = new Map<string, any>();
    for (const c of customers) map.set(c.id, c);
    return map;
  }, [customers]);

  const techniciansMap = useMemo(() => {
    const map = new Map<string, any>();
    for (const t of technicians) map.set(t.id, t);
    return map;
  }, [technicians]);

  const unitsMap = useMemo(() => {
    const map = new Map<string, any>();
    for (const u of units) map.set(u.id, u);
    return map;
  }, [units]);

  const customerUnits = useMemo(
    () => units.filter((u: any) => u.customerId === form.customerId),
    [units, form.customerId]
  );

  const selectedCustomerObj = useMemo(
    () => customersMap.get(form.customerId),
    [customersMap, form.customerId]
  );

  const acInventoryItems = useMemo(
    () => inventory.filter((i: any) => i.category === 'AC Baru' || i.category === 'AC Second'),
    [inventory]
  );

  const selectedInventoryUnitObj = useMemo(
    () => (selectedInventoryUnitId ? inventory.find((i: any) => i.id === selectedInventoryUnitId) : null),
    [inventory, selectedInventoryUnitId]
  );

  const activeDiscounts = useMemo(
    () => discounts.filter((d: any) => d.active),
    [discounts]
  );

  const leadTechnicians = useMemo(
    () => technicians.filter((t: any) => t.roleType?.includes('Teknisi') || t.specialty === 'cuci' || t.specialty === 'repair'),
    [technicians]
  );

  const helperTechnicians = useMemo(
    () => technicians.filter((t: any) => t.roleType?.includes('Helper') || t.specialty === 'helper'),
    [technicians]
  );

  // Filtered list (memoized so typing inside modal never re-scans workOrders!)
  const filteredWorkOrders = useMemo(() => {
    const trimmed = searchTerm.trim().toLowerCase();
    return workOrders.filter((wo: any) => {
      if (statusFilter !== 'ALL' && wo.status !== statusFilter) {
        return false;
      }
      if (!trimmed) return true;

      const cust = customersMap.get(wo.customerId);
      const tech = techniciansMap.get(wo.technicianId);
      const helper = wo.helperId ? techniciansMap.get(wo.helperId) : null;
      const unit = wo.unitId ? unitsMap.get(wo.unitId) : null;

      const matchId = String(wo.id || '').toLowerCase().includes(trimmed) || String(wo.woNumber || '').toLowerCase().includes(trimmed);
      const matchCust = cust?.name?.toLowerCase().includes(trimmed) || cust?.phone?.includes(trimmed);
      const matchTech = tech?.name?.toLowerCase().includes(trimmed) || helper?.name?.toLowerCase().includes(trimmed);
      const matchUnit = unit?.brand?.toLowerCase().includes(trimmed) || unit?.location?.toLowerCase().includes(trimmed);
      const matchJob = (wo.jobTypes ? wo.jobTypes.join(' ') : (wo.jobType || '')).toLowerCase().includes(trimmed);
      const matchComplaint = (wo.complaint || '').toLowerCase().includes(trimmed);
      return matchId || matchCust || matchTech || matchUnit || matchJob || matchComplaint;
    });
  }, [workOrders, statusFilter, searchTerm, customersMap, techniciansMap, unitsMap]);

  const handlePrintWoSpk = (wo: any) => {
    const woCust = customersMap.get(wo.customerId);
    const woUnit = wo.unitId ? unitsMap.get(wo.unitId) : null;
    const woTech = techniciansMap.get(wo.technicianId);
    const woHelper = wo.helperId ? techniciansMap.get(wo.helperId) : null;
    showToast(`Membuka dialog cetak otomatis SPK ${wo.id}...`, 'info');
    printReactDocument(
      <SpkDocumentA4
        selectedWo={wo}
        cust={woCust}
        unit={woUnit}
        tech={woTech}
        helper={woHelper}
        companySettings={companySettings}
        formatIDR={formatIDR}
        units={units}
        customers={customers}
        serviceTypes={serviceTypes}
      />,
      {
        title: `SPK-${wo.id}-${woCust?.name || 'Customer'}`,
        paperSize: 'A4',
        orientation: 'portrait',
        bodyClass: 'printing-spk-a4'
      }
    );
  };

  const handleResetFilter = useCallback(() => {
    setSearchTerm('');
    setStatusFilter('ALL');
  }, []);

  const tableActionsRef = useRef<any>({});
  tableActionsRef.current = {
    onApprove: handleApproveCustomerAndTech,
    onPrintSpk: handlePrintWoSpk,
    onQuickComplete: handleQuickCompleteWo,
    onEdit: handleOpenEdit,
    onOpenWa: handleOpenWaModalAndMarkRead,
    onRequestDelete: handleRequestDelete
  };

  return (
    <div className="space-y-6">
      {/* Header & New WO Button */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h2 className="text-xl font-bold text-slate-900">Work Orders (Pesanan Servis)</h2>
            <span className="bg-cyan-100 text-cyan-800 text-[10px] font-bold px-2 py-0.5 rounded-full">
              Otorisasi Admin / Manager
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola pesanan servis AC, penugasan teknisi, persetujuan tindakan on-site, hapus manual WO oleh admin, dan pengiriman invoice WhatsApp.
          </p>
        </div>
        <div className="flex items-center space-x-2">
          {handleRefreshData && (
            <button
              type="button"
              onClick={handleRefreshData}
              disabled={isRefreshing}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3.5 py-2.5 rounded-xl text-xs font-bold shadow-xs flex items-center space-x-1.5 cursor-pointer transition-all active:scale-95 disabled:opacity-75"
              title="Perbarui Data & Sinkronkan Invoice Terbaru"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-cyan-600 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh Data</span>
            </button>
          )}
          <button onClick={handleOpenAdd} className="bg-cyan-600 hover:bg-cyan-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-md flex items-center space-x-2 cursor-pointer transition-all">
            <Plus className="w-4 h-4"/>
            <span>Buat Work Order Baru</span>
          </button>
        </div>
      </div>

      {/* Search & Status Filter Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder="Cari No. WO, pelanggan, teknisi, unit..."
            className="w-full bg-slate-50 border border-slate-200 pl-9.5 pr-8 py-2 rounded-xl text-xs font-medium focus:outline-none focus:border-cyan-500 focus:bg-white transition-all"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
            >
              ✕
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-between md:justify-end">
          <div className="flex items-center space-x-2">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 py-2 px-3 rounded-xl text-xs font-semibold text-slate-700 focus:outline-none focus:border-cyan-500 cursor-pointer"
            >
              <option value="ALL">Semua Status ({workOrders.length})</option>
              <option value="Terjadwal">Terjadwal</option>
              <option value="Menunggu Persetujuan Pelanggan">Menunggu Persetujuan</option>
              <option value="Disetujui Pelanggan">Disetujui Pelanggan</option>
              <option value="Sedang dikerjakan">Sedang Dikerjakan</option>
              <option value="Selesai">Selesai</option>
            </select>
          </div>

          <div className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-3 py-1.5 rounded-lg border border-slate-200">
            Ditemukan: <b className="text-cyan-700">{filteredWorkOrders.length}</b> WO
          </div>
        </div>
      </div>

      {/* Work Orders Table (Memoized so typing in modal is instant) */}
      <WorkOrdersTable
        filteredWorkOrders={filteredWorkOrders}
        customersMap={customersMap}
        techniciansMap={techniciansMap}
        unitsMap={unitsMap}
        formatIDR={formatIDR}
        searchTerm={searchTerm}
        statusFilter={statusFilter}
        onResetFilter={handleResetFilter}
        actionsRef={tableActionsRef}
      />

      {/* Add / Edit WO Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-slate-950/60 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveWO} className="bg-white rounded-3xl max-w-2xl w-full p-6 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <h3 className="font-black text-slate-900 text-lg">{editWoItem ? 'Edit Work Order' : 'Buat Work Order Baru'}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-600"><XCircle className="w-6 h-6"/></button>
            </div>

            <div className="space-y-4 text-xs">
              {/* Pilihan Pelanggan */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">Pilih Pelanggan *</label>
                <select 
                  value={form.customerId} 
                  onChange={e => handleCustomerChangeInForm(e.target.value)} 
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                >
                  {customers.map((c: any) => (
                    <option key={c.id} value={c.id}>
                      {c.name} - {c.district || c.city || 'Jakarta'} ({c.phone})
                    </option>
                  ))}
                </select>
              </div>

              {/* Multi-Unit AC Selection & Layanan Tiap Unit / Pembelian Unit AC di Toko */}
              <div className="space-y-3 border border-slate-200 rounded-2xl p-3.5 bg-slate-50/70">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <div>
                    <label className="font-bold text-slate-800 text-xs block">
                      Pilih Unit AC & Jasa Masing-Masing Unit *
                    </label>
                    <p className="text-[11px] text-slate-500">
                      Pilih unit terdaftar pelanggan atau masukkan pesanan pembelian unit AC baru dari Coolpro AC.
                    </p>
                  </div>

                  {/* Mode Tabs */}
                  <div className="flex items-center space-x-1.5 self-start sm:self-auto bg-slate-200/80 p-1 rounded-xl text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => handleSwitchUnitMode(false)}
                      className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                        !isBuyingNewUnit 
                          ? 'bg-white text-slate-900 shadow-xs' 
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Unit Terdaftar ({customerUnits.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchUnitMode(true)}
                      className={`px-3 py-1 rounded-lg transition-all cursor-pointer flex items-center space-x-1 ${
                        isBuyingNewUnit 
                          ? 'bg-cyan-600 text-white shadow-xs' 
                          : 'text-slate-600 hover:text-cyan-700'
                      }`}
                    >
                      <span>🛒 Beli Unit di Kita & Pasang</span>
                    </button>
                  </div>
                </div>

                {/* TAB 1: UNIT AC TERDAFTAR PELANGGAN */}
                {!isBuyingNewUnit ? (
                  <div className="space-y-2.5">
                    {/* Bar Kontrol Checklist Unit Terdaftar */}
                    {customerUnits.length > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 bg-white px-3 py-2 rounded-xl border border-slate-200">
                        <span className="text-[11px] font-semibold text-slate-600">
                          Terpilih: <b className="text-slate-900">{form.selectedUnits.length}</b> dari {customerUnits.length} unit terdaftar
                        </span>
                        {form.selectedUnits.length > 0 ? (
                          <button
                            type="button"
                            onClick={handleClearRegisteredUnitsChecklist}
                            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-[11px] font-bold flex items-center space-x-1 cursor-pointer transition-all"
                            title="Kosongkan semua centang unit & layanan unit terdaftar (berguna jika pelanggan hanya membeli unit AC baru)"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Kosongkan Checklist</span>
                          </button>
                        ) : (
                          <span className="text-[10.5px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200">
                            ✓ Checklist Dikosongkan (0 layanan unit lama)
                          </span>
                        )}
                      </div>
                    )}

                    {customerUnits.length > 0 && form.selectedUnits.length === 0 && (
                      <div className="p-3 bg-cyan-50/90 border border-cyan-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-cyan-900">
                        <span>
                          Checklist unit lama sedang dikosongkan. Jika pelanggan membeli unit AC baru di Coolpro, silakan klik tab pembelian di sebelah kanan:
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSwitchUnitMode(true)}
                          className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-lg text-[11px] shrink-0 cursor-pointer shadow-xs"
                        >
                          🛒 Pilih Beli AC Baru & Pasang
                        </button>
                      </div>
                    )}

                    {/* List Unit AC Pelanggan */}
                    <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                      {customerUnits.map((u: any) => {
                        const selectedData = form.selectedUnits.find((su: any) => su.unitId === u.id);
                        const isSelected = !!selectedData;
                        return (
                          <div 
                            key={u.id} 
                            className={`p-3 rounded-xl border transition-all ${
                              isSelected 
                                ? 'bg-white border-cyan-400 shadow-sm ring-1 ring-cyan-400/30' 
                                : 'bg-slate-100/60 border-slate-200 opacity-75'
                            }`}
                          >
                            {/* Header Unit */}
                            <div className="flex items-start justify-between gap-2">
                              <label className="flex items-center space-x-2.5 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => handleToggleUnitSelection(u.id)}
                                  className="w-4 h-4 rounded text-cyan-600 focus:ring-cyan-500 cursor-pointer"
                                />
                                <div>
                                  <div className="flex items-center space-x-1.5">
                                    <span className="font-bold text-slate-900 text-xs">
                                      {u.brand} {u.model ? `(${u.model})` : ''} - {u.location || 'Ruangan'}
                                    </span>
                                    {(u.isPurchasedFromStore || u.purchaseSource === 'Beli di Coolpro AC') && (
                                      <span className="text-[9px] bg-emerald-100 text-emerald-800 font-bold px-1.5 py-0.2 rounded border border-emerald-300">
                                        🛒 Beli di Coolpro
                                      </span>
                                    )}
                                  </div>
                                  <span className="block text-[10.5px] text-slate-500">
                                    {u.pk || '1 PK'} • {u.type || 'Split Wall'} {u.serialNo ? `• SN: ${u.serialNo}` : ''}
                                  </span>
                                </div>
                              </label>
                              {isSelected && (
                                <div className="flex items-center space-x-1.5 shrink-0">
                                  <span className="text-xs font-bold text-cyan-800 bg-cyan-50 px-2.5 py-0.5 rounded border border-cyan-200">
                                    Subtotal: {formatIDR(selectedData?.serviceFee || 0)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleUnitSelection(u.id)}
                                    className="text-[10px] font-bold text-rose-600 hover:text-rose-800 bg-rose-50 hover:bg-rose-100 px-2 py-0.5 rounded border border-rose-200 cursor-pointer"
                                    title="Kosongkan layanan unit ini"
                                  >
                                    Kosongkan
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Pilihan Jasa Layanan Khusus Unit Ini */}
                            {isSelected && selectedData && (
                              <div className="mt-2.5 pt-2 border-t border-slate-100 pl-6 space-y-2">
                                <div>
                                  <span className="text-[10.5px] font-bold text-slate-700 block mb-1">
                                    Pilih Layanan untuk Unit {u.brand} ({selectedData.serviceNames.length} dipilih):
                                  </span>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                    {serviceTypes.map((srv: any) => {
                                      const isSrvChecked = selectedData.serviceNames.includes(srv.name);
                                      return (
                                        <label 
                                          key={srv.id} 
                                          className={`flex items-center space-x-2 p-1.5 rounded-lg border text-[11px] cursor-pointer transition-all ${
                                            isSrvChecked 
                                              ? 'bg-cyan-50/80 border-cyan-400 font-bold text-cyan-950' 
                                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                                          }`}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={isSrvChecked}
                                            onChange={() => handleToggleServiceForUnit(u.id, srv.name)}
                                            className="w-3.5 h-3.5 rounded text-cyan-600 focus:ring-cyan-500 cursor-pointer"
                                          />
                                          <span className="truncate">
                                            {srv.name} <span className="text-[10px] text-emerald-600">({formatIDR(srv.defaultFee)})</span>
                                          </span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>

                                {/* Catatan Tambahan Unit Ini */}
                                <div>
                                  <input
                                    type="text"
                                    placeholder={`Catatan pengerjaan untuk ${u.brand} (${u.location || 'Unit'})...`}
                                    value={selectedData.notes || ''}
                                    onChange={e => handleUpdateUnitNotes(u.id, e.target.value)}
                                    className="w-full bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg text-[11px] focus:outline-none focus:border-cyan-500"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {customerUnits.length === 0 && (
                        <div className="p-3.5 bg-amber-50 rounded-2xl border border-amber-200 text-amber-900 text-xs space-y-2">
                          <div className="flex items-center space-x-2 font-bold text-amber-900">
                            <span className="text-base">💡</span>
                            <span>Pelanggan ini belum memiliki Unit AC terdaftar!</span>
                          </div>
                          <p className="text-[11px] text-amber-800 leading-relaxed">
                            Jika pelanggan membeli unit AC baru / second di kita, silakan gunakan tombol <b>"Beli Unit di Kita & Pasang"</b> di atas untuk memilih unit dari stok gudang & jasa pemasangannya. Unit akan otomatis didaftarkan setelah WO tersimpan!
                          </p>
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => handleSwitchUnitMode(true)}
                              className="px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs flex items-center space-x-1.5 cursor-pointer shadow-xs"
                            >
                              <span>🛒 Beralih ke Mode Beli Unit di Kita & Pasang</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Form Tambah Unit Cepat untuk Pelanggan */}
                    <div className="pt-2 border-t border-slate-200">
                      {!showNewUnitForm ? (
                        <button
                          type="button"
                          onClick={() => setShowNewUnitForm(true)}
                          className="text-xs text-cyan-700 hover:text-cyan-800 font-bold flex items-center space-x-1 py-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>+ Tambah Unit AC Pelanggan Manual (Unit Sendiri)</span>
                        </button>
                      ) : (
                        <div className="bg-white p-3 rounded-xl border border-cyan-300 space-y-2 mt-1 shadow-sm">
                          <div className="flex justify-between items-center">
                            <span className="font-bold text-xs text-slate-800">Daftarkan Unit AC Baru</span>
                            <button
                              type="button"
                              onClick={() => setShowNewUnitForm(false)}
                              className="text-[11px] text-slate-400 hover:text-slate-600 font-medium cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                            <div>
                              <label className="font-semibold text-slate-600 block mb-0.5">Merek AC *</label>
                              <input
                                type="text"
                                value={newUnitBrand}
                                onChange={e => setNewUnitBrand(e.target.value)}
                                placeholder="Daikin, Sharp..."
                                className="w-full bg-slate-50 border border-slate-200 p-1.5 rounded-lg text-xs"
                              />
                            </div>
                            <div>
                              <label className="font-semibold text-slate-600 block mb-0.5">Model / Tipe</label>
                              <input
                                type="text"
                                value={newUnitModel}
                                onChange={e => setNewUnitModel(e.target.value)}
                                placeholder="Inverter..."
                                className="w-full bg-slate-50 border border-slate-200 p-1.5 rounded-lg text-xs"
                              />
                            </div>
                            <div>
                              <label className="font-semibold text-slate-600 block mb-0.5">Kapasitas (PK)</label>
                              <select
                                value={newUnitPk}
                                onChange={e => setNewUnitPk(e.target.value)}
                                className="w-full bg-slate-50 border border-slate-200 p-1.5 rounded-lg text-xs"
                              >
                                <option value="0.5 PK">0.5 PK (1/2 PK)</option>
                                <option value="0.75 PK">0.75 PK (3/4 PK)</option>
                                <option value="1 PK">1 PK</option>
                                <option value="1.5 PK">1.5 PK</option>
                                <option value="2 PK">2 PK</option>
                                <option value="2.5 PK">2.5 PK</option>
                              </select>
                            </div>
                            <div>
                              <label className="font-semibold text-slate-600 block mb-0.5">Lokasi Pasang</label>
                              <input
                                type="text"
                                value={newUnitLocation}
                                onChange={e => setNewUnitLocation(e.target.value)}
                                placeholder="Kamar Tamu..."
                                className="w-full bg-slate-50 border border-slate-200 p-1.5 rounded-lg text-xs"
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={handleAddNewUnitToCustomer}
                            className="w-full bg-cyan-600 hover:bg-cyan-700 text-white py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-xs"
                          >
                            Simpan & Masukkan ke Work Order
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  /* TAB 2: PEMBELIAN UNIT AC DI KITA & JASA PEMASANGAN BARU */
                  <div className="bg-gradient-to-br from-cyan-50/90 via-sky-50/60 to-white rounded-2xl border-2 border-cyan-400 p-4 space-y-3.5 shadow-sm">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cyan-200/80 pb-2.5">
                      <div className="flex items-center space-x-2.5">
                        <div className="w-8 h-8 rounded-xl bg-cyan-600 text-white flex items-center justify-center font-black text-sm shadow-sm">
                          🛒
                        </div>
                        <div>
                          <h4 className="font-black text-slate-900 text-xs sm:text-sm">
                            Pembelian Unit AC di Coolpro & Jasa Pemasangan Baru
                          </h4>
                          <p className="text-[11px] text-slate-600">
                            Unit AC akan otomatis dimasukkan ke stok suku cadang (partsUsed), dan otomatis didaftarkan ke data unit pelanggan setelah WO dibuat & dikerjakan!
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full border border-emerald-300 self-start sm:self-auto shrink-0">
                        ✓ Auto Registrasi Unit
                      </span>
                    </div>

                    {/* Status Checklist Unit Terdaftar Lama (Bisa Dikosongkan Langsung di Sini) */}
                    {customerUnits.length > 0 && (
                      form.selectedUnits.length > 0 ? (
                        <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-amber-950">
                          <div>
                            <span className="font-bold">⚠️ {form.selectedUnits.length} unit terdaftar lama masih tercentang</span>
                            <span className="text-amber-800 block text-[10.5px]">
                              Jika hanya membeli & memasang unit AC baru tanpa servis unit lama, kosongkan checklist unit terdaftar agar biaya jasa unit lama tidak ikut tertagih.
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={handleClearRegisteredUnitsChecklist}
                            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-lg text-[11px] shrink-0 cursor-pointer shadow-xs flex items-center space-x-1"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Kosongkan Unit Terdaftar</span>
                          </button>
                        </div>
                      ) : (
                        <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl px-3 py-2 text-[11px] text-emerald-900 flex items-center justify-between">
                          <span>✓ Checklist unit terdaftar sudah dikosongkan (khusus pembelian & instalasi unit baru).</span>
                          <button
                            type="button"
                            onClick={() => handleSwitchUnitMode(false)}
                            className="text-cyan-700 hover:underline font-bold cursor-pointer shrink-0 ml-2"
                          >
                            Pilih Unit Lama
                          </button>
                        </div>
                      )
                    )}

                    {/* 1. Pilihan Unit dari Stok Gudang (Kategori: AC Baru & AC Second) */}
                    <div className="bg-white p-3 rounded-xl border border-cyan-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-slate-800">
                          1. Pilih Unit dari Stok Gudang (Kategori: AC Baru / AC Second)
                        </label>
                        <span className="text-[10px] text-cyan-700 font-semibold">Terkoneksi langsung ke Stok Gudang</span>
                      </div>
                      <select
                        value={selectedInventoryUnitId}
                        onChange={e => handleSelectInventoryUnit(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-300 p-2 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:border-cyan-500"
                      >
                        <option value="">-- [Kustom / Input Manual Spesifikasi AC] --</option>
                        {acInventoryItems.map((inv: any) => (
                          <option key={inv.id} value={inv.id}>
                            [{inv.category}] {inv.name} — Stok: {inv.stock} {inv.unit} — Harga: {formatIDR(inv.sellPrice)}
                          </option>
                        ))}
                      </select>
                      {selectedInventoryUnitObj && (
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] bg-cyan-50/70 p-2 rounded-lg border border-cyan-200">
                          <span className="text-cyan-950 font-semibold">
                            ✓ Unit AC otomatis masuk rincian invoice: <b>{formatIDR(selectedInventoryUnitObj.sellPrice)}</b>
                          </span>
                          <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${selectedInventoryUnitObj.stock > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                            Sisa Stok: {selectedInventoryUnitObj.stock} Unit
                          </span>
                        </div>
                      )}
                    </div>

                    {/* 2. Spesifikasi Unit AC yang Dibeli */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-slate-800">
                        2. Spesifikasi Unit AC yang Dibeli Pelanggan
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 text-xs">
                        <div>
                          <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">Merek *</label>
                          <input
                            type="text"
                            value={purchasedUnitBrand}
                            onChange={e => setPurchasedUnitBrand(e.target.value)}
                            placeholder="Daikin..."
                            className="w-full bg-white border border-slate-300 p-2 rounded-lg text-xs font-semibold focus:outline-none focus:border-cyan-500"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">Kapasitas (PK) *</label>
                          <select
                            value={purchasedUnitPk}
                            onChange={e => setPurchasedUnitPk(e.target.value)}
                            className="w-full bg-white border border-slate-300 p-2 rounded-lg text-xs font-semibold focus:outline-none focus:border-cyan-500"
                          >
                            <option value="0.5 PK">0.5 PK (1/2 PK)</option>
                            <option value="0.75 PK">0.75 PK (3/4 PK)</option>
                            <option value="1 PK">1 PK</option>
                            <option value="1.5 PK">1.5 PK</option>
                            <option value="2 PK">2 PK</option>
                            <option value="2.5 PK">2.5 PK</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">Tipe AC</label>
                          <select
                            value={purchasedUnitType}
                            onChange={e => setPurchasedUnitType(e.target.value)}
                            className="w-full bg-white border border-slate-300 p-2 rounded-lg text-xs font-semibold focus:outline-none focus:border-cyan-500"
                          >
                            <option value="Split Wall">Split Wall</option>
                            <option value="Inverter Split">Inverter Split</option>
                            <option value="Cassette">Cassette</option>
                            <option value="Standing Floor">Standing Floor</option>
                            <option value="Central">Central</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">Kondisi Unit</label>
                          <select
                            value={purchasedUnitCondition}
                            onChange={e => {
                              const cond = e.target.value as 'baru' | 'second';
                              setPurchasedUnitCondition(cond);
                              setPurchasedUnitWarrantyDays(cond === 'second' ? 90 : 365);
                            }}
                            className="w-full bg-white border border-slate-300 p-2 rounded-lg text-xs font-semibold focus:outline-none focus:border-cyan-500"
                          >
                            <option value="baru">AC Baru (Grs 1 Thn)</option>
                            <option value="second">AC Second (Grs 3 Bln)</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">Lokasi Pasang *</label>
                          <input
                            type="text"
                            value={purchasedUnitLocation}
                            onChange={e => setPurchasedUnitLocation(e.target.value)}
                            placeholder="Ruang Tamu..."
                            className="w-full bg-white border border-slate-300 p-2 rounded-lg text-xs font-semibold focus:outline-none focus:border-cyan-500"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-semibold text-slate-600 block mb-0.5">No. Seri (SN)</label>
                          <input
                            type="text"
                            value={purchasedUnitSerial}
                            onChange={e => setPurchasedUnitSerial(e.target.value)}
                            placeholder="Auto jika kosong"
                            className="w-full bg-white border border-slate-300 p-2 rounded-lg text-xs font-mono focus:outline-none focus:border-cyan-500"
                          />
                        </div>
                      </div>
                    </div>

                    {/* 3. Pilihan Jasa Layanan Pemasangan */}
                    <div className="bg-white p-3 rounded-xl border border-cyan-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-slate-800">
                          3. Pilih Jasa Pemasangan / Layanan Terkait Unit Baru ({purchasedUnitServices.length} dipilih) *
                        </label>
                        <span className="text-[11px] font-bold text-cyan-800 bg-cyan-50 px-2 py-0.5 rounded border border-cyan-200">
                          Biaya Jasa: {formatIDR(
                            purchasedUnitServices.reduce((acc, sName) => {
                              const s = serviceTypes.find((st: any) => st.name === sName);
                              return acc + (s?.defaultFee || 350000);
                            }, 0)
                          )}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5">
                        {serviceTypes.map((srv: any) => {
                          const isChecked = purchasedUnitServices.includes(srv.name);
                          return (
                            <label
                              key={srv.id}
                              className={`flex items-center space-x-2 p-2 rounded-lg border text-xs cursor-pointer transition-all ${
                                isChecked
                                  ? 'bg-cyan-50 border-cyan-400 font-bold text-cyan-950 shadow-xs'
                                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleTogglePurchasedUnitService(srv.name)}
                                className="w-4 h-4 rounded text-cyan-600 focus:ring-cyan-500 cursor-pointer"
                              />
                              <div className="truncate">
                                <span>{srv.name}</span>
                                <span className="block text-[10px] text-emerald-600 font-medium">{formatIDR(srv.defaultFee)}</span>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 flex items-center space-x-2 text-[11px] text-emerald-900">
                      <span className="text-base">✓</span>
                      <span>
                        Unit AC ini akan otomatis tersimpan ke data unit pelanggan <b>{selectedCustomerObj?.name || 'Pelanggan'}</b> dengan garansi aktif dan muncul di SPK serta Invoice.
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Penggunaan Suku Cadang & Material (Terkoneksi ke Stok Inventaris) */}
              <div className="space-y-3 border border-slate-200 rounded-2xl p-3.5 bg-slate-50/70">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Package className="w-4 h-4 text-cyan-600" />
                    <label className="font-bold text-slate-800 text-xs">
                      Suku Cadang & Material (Terkoneksi ke Stok Inventaris)
                    </label>
                  </div>
                  <span className="text-xs bg-cyan-100 text-cyan-800 font-bold px-2.5 py-0.5 rounded-full border border-cyan-200">
                    {form.partsUsed.length} Item Terpilih
                  </span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Pilih suku cadang atau material jika pekerjaan ini memerlukan penggantian/penambahan (stok inventaris otomatis terpotong saat disimpan).
                </p>

                {/* Input Selector Row */}
                <div className="bg-white p-2.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="flex-1">
                    <select
                      value={selectedPartIdToAdd}
                      onChange={e => setSelectedPartIdToAdd(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 p-2 rounded-lg text-xs font-medium focus:outline-none focus:border-cyan-500"
                    >
                      <option value="">-- Pilih Suku Cadang / Freon / Material / Unit AC --</option>
                      {inventory.map((item: any) => (
                        <option key={item.id} value={item.id} disabled={item.stock <= 0}>
                          [{item.code}] {item.name} ({item.category}) — Stok: {item.stock} {item.unit} ({formatIDR(item.sellPrice)}) {item.stock <= 0 ? '— [HABIS]' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="w-24">
                    <input
                      type="number"
                      min="1"
                      value={selectedPartQtyToAdd}
                      onChange={e => setSelectedPartQtyToAdd(Math.max(1, Number(e.target.value)))}
                      className="w-full bg-slate-50 border border-slate-200 p-2 rounded-lg text-xs font-bold text-center focus:outline-none focus:border-cyan-500"
                      placeholder="Qty"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleAddPartToWo}
                    className="px-3.5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-lg text-xs font-bold flex items-center justify-center space-x-1.5 shadow-xs cursor-pointer shrink-0 transition-all"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambahkan</span>
                  </button>
                </div>

                {/* Attached Parts List */}
                {form.partsUsed && form.partsUsed.length > 0 ? (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {form.partsUsed.map((part: any, pIdx: number) => {
                      const itemSubtotal = (Number(part.qty) || 0) * (Number(part.price) || 0);
                      return (
                        <div key={pIdx} className="bg-white p-2.5 rounded-xl border border-slate-200 flex items-center justify-between text-xs shadow-xs">
                          <div className="flex items-center space-x-2.5">
                            <span className="font-mono font-bold text-cyan-700 text-[11px] bg-cyan-50 px-2 py-0.5 rounded border border-cyan-100">
                              {part.code}
                            </span>
                            <div>
                              <p className="font-bold text-slate-900 leading-tight">{part.name}</p>
                              <p className="text-[10.5px] text-slate-500">
                                {part.qty} {part.unit} × {formatIDR(part.price)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center space-x-3">
                            <span className="font-bold text-slate-800">{formatIDR(itemSubtotal)}</span>
                            <button
                              type="button"
                              onClick={() => handleRemovePartFromWo(part.partId)}
                              className="text-rose-500 hover:text-rose-700 p-1 rounded-md hover:bg-rose-50 transition-all cursor-pointer"
                              title="Hapus dari Work Order"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-2.5 bg-white/70 border border-dashed border-slate-200 rounded-xl text-slate-400 text-[11px]">
                    Belum ada suku cadang yang digunakan untuk pesanan ini.
                  </div>
                )}

                {/* Live Cost Summary */}
                <div className="bg-white p-3 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 text-[11px]">Biaya Suku Cadang:</span>
                    <span className="font-bold text-slate-900 ml-1.5">{formatIDR(form.partsFee)}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-500 text-[11px]">Estimasi Total Biaya (Jasa + Suku Cadang):</span>
                    <span className="font-black text-cyan-700 ml-2 text-sm">
                      {formatIDR((Number(form.serviceFee) || 0) + (Number(form.partsFee) || 0))}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Total Biaya Jasa (IDR)</label>
                  <input type="number" value={form.serviceFee} onChange={e => setForm({...form, serviceFee: Number(e.target.value)})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"/>
                </div>
                <div>
                  {(() => {
                    const autoMasterWarranty = syncFormTotals(
                      form.selectedUnits,
                      isBuyingNewUnit,
                      purchasedUnitServices
                    ).maxWarranty;
                    const currentWarrantyNum = form.warrantyDays === '' ? null : Number(form.warrantyDays);
                    const isEditedManually = currentWarrantyNum !== null && currentWarrantyNum !== autoMasterWarranty;
                    return (
                      <>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-bold text-slate-700">Garansi (Hari)</label>
                          {isEditedManually && (
                            <button
                              type="button"
                              onClick={() => setForm({ ...form, warrantyDays: autoMasterWarranty })}
                              className="text-[10px] font-bold text-cyan-700 hover:text-cyan-900 underline cursor-pointer"
                            >
                              Ikut Master ({autoMasterWarranty} Hari)
                            </button>
                          )}
                        </div>
                        <input
                          type="number"
                          min={0}
                          value={form.warrantyDays}
                          onChange={e => setForm({
                            ...form,
                            warrantyDays: e.target.value === '' ? '' : Math.max(0, Number(e.target.value))
                          })}
                          className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                        />
                        <p className="text-[10px] text-slate-500 mt-1">
                          {isEditedManually
                            ? `Diedit manual oleh Admin • Default Master Jasa: ${autoMasterWarranty} Hari`
                            : `Otomatis dari Master Jasa Layanan (${autoMasterWarranty} Hari) • Bisa diedit`}
                        </p>
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* PENERAPAN MULTI-DISKON & PROMO */}
              {(() => {
                const subtotal = (Number(form.serviceFee) || 0) + (Number(form.partsFee) || 0);
                const multiResult = calculateMultiDiscounts(
                  form.selectedDiscountIds || [],
                  form.customDiscountValue || 0,
                  subtotal
                );
                const { appliedList, validDiscounts, totalDiscount, grandTotal } = multiResult;
                const selectedIds = form.selectedDiscountIds || [];
                const isCustomSelected = selectedIds.includes('custom');

                return (
                  <div className="bg-gradient-to-br from-emerald-50/60 via-slate-50 to-cyan-50/50 border border-emerald-200/90 rounded-2xl p-3.5 space-y-3.5 shadow-xs">
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-emerald-100 pb-2.5">
                      <div className="flex items-center space-x-2.5">
                        <span className="p-2 bg-emerald-600 text-white rounded-xl shadow-xs">
                          <Tag className="w-4 h-4" />
                        </span>
                        <div>
                          <div className="flex items-center space-x-2">
                            <h4 className="font-bold text-slate-900 text-xs sm:text-sm">Penerapan Diskon & Promo</h4>
                            <span className="bg-emerald-100 text-emerald-800 text-[10px] font-black px-2 py-0.5 rounded-full border border-emerald-200">
                              Bisa &gt; 1 Diskon
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500">Pilih satu atau beberapa kupon promo aktif & gabungkan dengan diskon khusus</p>
                        </div>
                      </div>
                      {totalDiscount > 0 && (
                        <div className="self-start sm:self-auto flex items-center space-x-1.5 bg-emerald-600 text-white px-3 py-1 rounded-xl shadow-xs text-xs font-black">
                          <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                          <span>Total Hemat {formatIDR(totalDiscount)}</span>
                        </div>
                      )}
                    </div>

                    {/* Kupon Promo dari Master Data */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-700 flex items-center space-x-1.5">
                          <span>Kupon Diskon Master Data</span>
                          <span className="text-slate-400 font-normal">({activeDiscounts.length} promo tersedia)</span>
                        </label>
                        {selectedIds.filter(id => id !== 'custom').length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const remaining = selectedIds.filter(id => id === 'custom');
                              const res = calculateMultiDiscounts(remaining, form.customDiscountValue, subtotal);
                              setForm(prev => ({
                                ...prev,
                                selectedDiscountIds: remaining,
                                discountsApplied: res.validDiscounts,
                                discount: res.totalDiscount,
                                discountId: remaining.join(','),
                                discountCode: res.validDiscounts.map(d => d.code).join(' + '),
                                discountValue: res.totalDiscount,
                                discountType: res.validDiscounts.length > 1 ? 'multi' : (res.validDiscounts[0]?.type || 'none')
                              }));
                            }}
                            className="text-[10px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                          >
                            Reset Pilihan Kupon
                          </button>
                        )}
                      </div>

                      {activeDiscounts.length === 0 ? (
                        <div className="p-3 bg-white/80 rounded-xl border border-slate-200 text-slate-500 text-xs text-center italic">
                          Belum ada kupon diskon aktif di Master Data Diskon. Silakan buat kupon di menu Master Data Diskon.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {activeDiscounts.map((d: any) => {
                            const isSelected = selectedIds.includes(d.id);
                            const appliedItem = appliedList.find(a => a.id === d.id);
                            const isEligible = d.minSpend <= 0 || subtotal >= d.minSpend;

                            let previewDiscount = 0;
                            if (d.type === 'percentage') {
                              previewDiscount = Math.round(subtotal * (Number(d.value) / 100));
                              if (d.maxDiscount && d.maxDiscount > 0) {
                                previewDiscount = Math.min(previewDiscount, d.maxDiscount);
                              }
                            } else {
                              previewDiscount = Number(d.value) || 0;
                            }
                            previewDiscount = Math.min(previewDiscount, subtotal);

                            return (
                              <button
                                key={d.id}
                                type="button"
                                onClick={() => handleToggleDiscount(d.id)}
                                className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer relative flex flex-col justify-between ${
                                  isSelected
                                    ? 'bg-emerald-50/90 border-emerald-500 ring-2 ring-emerald-500/30 shadow-xs'
                                    : 'bg-white/90 border-slate-200/90 hover:border-cyan-300 hover:bg-white shadow-2xs'
                                }`}
                              >
                                <div>
                                  <div className="flex items-start justify-between gap-1 mb-1">
                                    <div className="flex items-center space-x-1.5">
                                      <div
                                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 text-white ${
                                          isSelected ? 'bg-emerald-600 border-emerald-600' : 'border-slate-300 bg-white'
                                        }`}
                                      >
                                        {isSelected && (
                                          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                          </svg>
                                        )}
                                      </div>
                                      <span className="font-mono font-black text-[11px] bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded border border-slate-200">
                                        {d.code}
                                      </span>
                                    </div>
                                    <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-700 border border-cyan-200 shrink-0">
                                      {d.type === 'percentage' ? `${d.value}% OFF` : `Potongan ${formatIDR(d.value)}`}
                                    </span>
                                  </div>
                                  <p className="text-xs font-bold text-slate-900 line-clamp-1">{d.name}</p>
                                  {d.type === 'percentage' && d.maxDiscount > 0 && (
                                    <p className="text-[10px] text-slate-500 mt-0.5">
                                      Maks. diskon {formatIDR(d.maxDiscount)}
                                    </p>
                                  )}
                                </div>

                                <div className="mt-2 pt-1.5 border-t border-slate-100 flex items-center justify-between text-[10.5px]">
                                  <span className={`text-[10px] ${!isEligible ? 'text-amber-600 font-semibold' : 'text-slate-500'}`}>
                                    {d.minSpend > 0 ? `Min. ${formatIDR(d.minSpend)}` : 'Tanpa min. belanja'}
                                  </span>
                                  {isSelected ? (
                                    appliedItem?.valid ? (
                                      <span className="font-black text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded text-[10.5px]">
                                        -{formatIDR(appliedItem.amount)}
                                      </span>
                                    ) : (
                                      <span className="text-amber-600 font-bold text-[9.5px]">
                                        Syarat belum capai
                                      </span>
                                    )
                                  ) : isEligible && previewDiscount > 0 ? (
                                    <span className="text-cyan-700 font-bold text-[10px]">
                                      +Hemat {formatIDR(previewDiscount)}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400 text-[10px]">Pilih kupon</span>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Diskon Manual Tambahan (Kustom) */}
                    <div className="bg-white/95 rounded-xl border border-slate-200/90 p-3 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <label
                          className="flex items-center space-x-2 cursor-pointer select-none"
                          onClick={() => handleCustomDiscountToggle(!isCustomSelected)}
                        >
                          <div
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 text-white transition-colors ${
                              isCustomSelected ? 'bg-cyan-600 border-cyan-600' : 'border-slate-300 bg-white'
                            }`}
                          >
                            {isCustomSelected && (
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </div>
                          <span className="text-xs font-bold text-slate-800">
                            Tambahkan Diskon Manual Kustom (Opsional)
                          </span>
                        </label>
                        {isCustomSelected && (
                          <span className="text-[10px] font-bold text-cyan-700 bg-cyan-50 px-2 py-0.5 rounded border border-cyan-200">
                            Aktif
                          </span>
                        )}
                      </div>

                      {isCustomSelected && (
                        <div className="pt-1.5 border-t border-slate-100 space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                            <div className="relative flex-1">
                              <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">Rp</span>
                              <input
                                type="number"
                                min="0"
                                value={form.customDiscountValue || ''}
                                onChange={e => handleCustomDiscountAmountChange(Number(e.target.value))}
                                className="w-full bg-slate-50 border border-slate-200 pl-9 pr-3 py-2 rounded-xl font-bold text-xs text-slate-900 focus:outline-none focus:border-cyan-500"
                                placeholder="Masukkan nominal diskon manual"
                              />
                            </div>
                            <div className="flex items-center gap-1 flex-wrap">
                              {[10000, 25000, 50000, 100000].map(amt => (
                                <button
                                  key={amt}
                                  type="button"
                                  onClick={() => handleCustomDiscountAmountChange((form.customDiscountValue || 0) + amt)}
                                  className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[10px] font-bold cursor-pointer"
                                >
                                  +{formatIDR(amt).replace('Rp ', '')}
                                </button>
                              ))}
                              {form.customDiscountValue > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleCustomDiscountAmountChange(0)}
                                  className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-lg text-[10px] font-bold cursor-pointer"
                                >
                                  Nol
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-[10.5px] text-slate-500 italic">
                            Diskon kustom manual akan diakumulasikan bersama kupon promo yang terpilih.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Breakdown Cost Box & Summary */}
                    <div className="bg-white rounded-xl p-3 border border-slate-200 text-xs space-y-2 shadow-2xs">
                      <div className="flex justify-between text-slate-600 text-[11px]">
                        <span>Subtotal (Jasa {formatIDR(Number(form.serviceFee) || 0)} + Suku Cadang {formatIDR(Number(form.partsFee) || 0)}):</span>
                        <span className="font-bold text-slate-800">{formatIDR(subtotal)}</span>
                      </div>

                      {/* Rincian Setiap Diskon yang Aktif */}
                      {validDiscounts.length > 0 && (
                        <div className="py-2 border-y border-dashed border-emerald-200 space-y-1">
                          <div className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider flex items-center justify-between">
                            <span>Rincian {validDiscounts.length} Diskon Diterapkan:</span>
                            <span className="font-mono text-emerald-600">Total Potongan</span>
                          </div>
                          {validDiscounts.map((item: any, idx: number) => (
                            <div key={idx} className="flex justify-between items-center text-emerald-700 text-[11px]">
                              <span className="flex items-center space-x-1.5 truncate">
                                <Tag className="w-3 h-3 text-emerald-600 shrink-0" />
                                <span className="font-mono font-bold">[{item.code}]</span>
                                <span className="text-slate-700 truncate">{item.name}:</span>
                              </span>
                              <span className="font-bold shrink-0">-{formatIDR(item.amount)}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Total Potongan Diskon */}
                      {totalDiscount > 0 && (
                        <div className="flex justify-between text-emerald-700 text-[11px] font-bold">
                          <span>Total Penghematan Diskon:</span>
                          <span>-{formatIDR(totalDiscount)}</span>
                        </div>
                      )}

                      {/* Grand Total */}
                      <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                        <div>
                          <span className="font-bold text-slate-900 text-xs block">Total Biaya Akhir (Grand Total):</span>
                          <span className="text-[10px] text-slate-500">Biaya bersih yang harus dibayar customer</span>
                        </div>
                        <span className="font-black text-cyan-700 text-base sm:text-lg">{formatIDR(grandTotal)}</span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Teknisi Utama Ditugaskan *</label>
                  <select value={form.technicianId} onChange={e => setForm({...form, technicianId: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    {leadTechnicians.map((t: any) => <option key={t.id} value={t.id}>{t.name} ({t.roleType || t.specialty})</option>)}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Helper / Asisten Teknisi (Opsional)</label>
                  <select value={form.helperId || ''} onChange={e => setForm({...form, helperId: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                    <option value="">-- Tanpa Helper (Sendiri) --</option>
                    {helperTechnicians.map((t: any) => <option key={t.id} value={t.id}>{t.name} (Helper)</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Tanggal</label>
                  <input type="date" value={form.scheduleDate} onChange={e => setForm({...form, scheduleDate: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"/>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Jam Mulai</label>
                  <input type="time" value={form.startTime} onChange={e => setForm({...form, startTime: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"/>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Jam Selesai</label>
                  <input type="time" value={form.endTime} onChange={e => setForm({...form, endTime: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"/>
                </div>
              </div>

              {/* Status Pekerjaan Work Order */}
              <div className="bg-slate-50/90 p-3 rounded-2xl border border-slate-200 space-y-1.5">
                <label className="font-bold text-slate-800 block text-xs flex items-center justify-between">
                  <span>Status Pekerjaan Work Order *</span>
                  {form.status === 'Selesai' && (
                    <span className="text-[10px] bg-emerald-600 text-white font-black px-2 py-0.5 rounded-full uppercase tracking-wider flex items-center space-x-1">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Invoice Otomatis Diterbitkan</span>
                    </span>
                  )}
                </label>
                <select
                  value={form.status || 'Terjadwal'}
                  onChange={e => setForm({ ...form, status: e.target.value })}
                  className={`w-full p-2.5 rounded-xl font-bold text-xs focus:outline-none transition-all ${
                    form.status === 'Selesai'
                      ? 'bg-emerald-50 border-2 border-emerald-400 text-emerald-900 shadow-xs'
                      : 'bg-white border border-slate-300 text-slate-800 focus:border-cyan-500'
                  }`}
                >
                  <option value="Terjadwal">Terjadwal</option>
                  <option value="Konfirmasi">Konfirmasi</option>
                  <option value="Dalam perjalanan">Dalam perjalanan</option>
                  <option value="Sedang dikerjakan">Sedang dikerjakan</option>
                  <option value="Menunggu Persetujuan Pelanggan">Menunggu Persetujuan Pelanggan</option>
                  <option value="Disetujui Pelanggan">Disetujui Pelanggan</option>
                  <option value="Selesai">✓ Selesai (Otomatis Buat & Terbitkan Invoice)</option>
                  <option value="Batal">Batal</option>
                </select>
                {form.status === 'Selesai' ? (
                  <p className="text-[11px] text-emerald-700 font-medium flex items-center space-x-1.5 pt-0.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Saat disimpan, sistem akan otomatis membuat dokumen Invoice Fisik resmi (A5 Lanskap) dengan rincian biaya & multi-diskon.</span>
                  </p>
                ) : (
                  <p className="text-[10.5px] text-slate-500">
                    Pilih status "Selesai" untuk otomatis menerbitkan tagihan invoice fisik resmi.
                  </p>
                )}
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Keluhan Pelanggan</label>
                <textarea rows={2} value={form.complaint} onChange={e => setForm({...form, complaint: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500" placeholder="Keluhan yang dilaporkan pelanggan..."></textarea>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Hasil Pemeriksaan & Diagnosis Awal Teknisi</label>
                <textarea rows={2} value={form.diagnosis} onChange={e => setForm({...form, diagnosis: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500" placeholder="Hasil pemeriksaan awal unit AC..."></textarea>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between border-t border-slate-100">
              {editWoItem && (
                <button
                  type="button"
                  onClick={() => {
                    const toDelete = editWoItem;
                    setShowModal(false);
                    handleRequestDelete(toDelete);
                  }}
                  className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl font-bold text-xs flex items-center space-x-1.5 transition-all cursor-pointer"
                  title="Hapus Work Order Ini Secara Manual oleh Admin"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                  <span>Hapus WO</span>
                </button>
              )}
              <div className="flex items-center space-x-2 ml-auto">
                <button type="button" onClick={() => setShowModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer">Batal</button>
                <button type="submit" className="px-5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl font-bold text-xs shadow-md cursor-pointer">Simpan Work Order</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Manual Delete Confirmation Modal for Admin */}
      {woToDelete && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-rose-200">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 border border-rose-200">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base sm:text-lg">Konfirmasi Hapus Work Order</h3>
                  <p className="text-xs text-rose-600 font-semibold">Tindakan Manual Otorisasi Admin</p>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setWoToDelete(null)} 
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>

            {/* WO Details Summary */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs space-y-2.5">
              <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                <span className="font-mono font-bold text-cyan-700 text-sm">{woToDelete.id}</span>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${woToDelete.status === 'Selesai' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-800'}`}>
                  {woToDelete.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-slate-700">
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Pelanggan</span>
                  <span className="font-bold text-slate-900">{customers.find((c: any) => c.id === woToDelete.customerId)?.name || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Unit AC</span>
                  <span className="font-medium text-slate-800">
                    {(() => {
                      const u = units.find((item: any) => item.id === woToDelete.unitId);
                      return u ? `${u.brand} (${u.location})` : '-';
                    })()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Teknisi Bertugas</span>
                  <span className="font-medium text-slate-800">{technicians.find((t: any) => t.id === woToDelete.technicianId)?.name || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Jadwal Servis</span>
                  <span className="font-medium text-slate-800">{woToDelete.scheduleDate} ({woToDelete.startTime} - {woToDelete.endTime})</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-xs">
                <span className="text-slate-500">Total Biaya Servis:</span>
                <span className="font-black text-slate-900 text-sm">{formatIDR(woToDelete.totalCost || woToDelete.serviceFee)}</span>
              </div>
            </div>

            {/* Linked Invoice Option */}
            {(() => {
              const linkedInvoice = invoices?.find((inv: any) => inv.woId === woToDelete.id);
              if (!linkedInvoice) return null;
              return (
                <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl flex items-start space-x-2.5">
                  <input
                    type="checkbox"
                    id="deleteLinkedInv"
                    checked={deleteLinkedInvoice}
                    onChange={e => setDeleteLinkedInvoice(e.target.checked)}
                    className="mt-0.5 rounded text-rose-600 focus:ring-rose-500 w-4 h-4 cursor-pointer"
                  />
                  <label htmlFor="deleteLinkedInv" className="text-xs text-amber-950 font-medium cursor-pointer">
                    <span className="font-bold block">Hapus juga Invoice Tagihan Terkait ({linkedInvoice.id})</span>
                    <span className="text-[11px] text-amber-800">
                      Total tagihan: {formatIDR(linkedInvoice.total)} (Status: {linkedInvoice.status}). Centang untuk sekaligus membersihkan tagihan ini dari sistem.
                    </span>
                  </label>
                </div>
              );
            })()}

            {/* Warning Alert */}
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 flex items-start space-x-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Apakah Anda yakin ingin menghapus Work Order ini?</p>
                <p className="text-[11px] text-rose-700 mt-0.5">
                  Tindakan ini dilakukan oleh Admin dan bersifat permanen. Data pekerjaan, penugasan teknisi, dan riwayat status akan dihapus dari sistem.
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setWoToDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={executeDeleteWo}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus Work Order</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WA Invoice Modal */}
      {showWaModal && liveActiveWoForWa && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <h3 className="font-black text-slate-900 text-lg">Admin Mengirim Invoice WhatsApp</h3>
              <button type="button" onClick={() => setShowWaModal(false)} className="text-slate-400 hover:text-slate-600"><XCircle className="w-6 h-6"/></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Metode Pembayaran / Rekening Tujuan ({liveActiveWoForWa.id})</label>
                {(() => {
                  const linkedInv = invoices.find((inv: any) => inv.woId === liveActiveWoForWa.id);
                  const currentMethod = linkedInv?.paymentMethod || liveActiveWoForWa.paymentMethod || '';
                  const hasMatchingOpt = woBankPaymentOptions.some((opt: any) => opt.value === currentMethod);
                  return (
                    <select
                      value={currentMethod}
                      onChange={e => handleChangeWoWaPaymentMethod(liveActiveWoForWa.id, e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-700 focus:outline-none focus:border-cyan-500"
                    >
                      {!hasMatchingOpt && currentMethod && (
                        <option value={currentMethod}>{currentMethod}</option>
                      )}
                      {woBankPaymentOptions.map((opt: any) => (
                        <option key={opt.key} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  );
                })()}
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Pilih Template Pesan / Invoice</label>
                <select value={selectedTemplateId} onChange={e => setSelectedTemplateId(e.target.value)} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                  {whatsappTemplates.map((t: any) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Preview Isi Pesan WhatsApp:</label>
                <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 font-mono text-[11px] text-slate-700 whitespace-pre-wrap max-h-48 overflow-y-auto">
                  {(() => {
                    const tmp = whatsappTemplates.find((t: any) => t.id === selectedTemplateId);
                    if (!tmp) return '';
                    return buildWoWaMessage(liveActiveWoForWa, tmp);
                  })()}
                </div>
              </div>
            </div>
            <div className="pt-2 flex justify-end space-x-2">
              <button type="button" onClick={() => setShowWaModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs cursor-pointer">Batal</button>
              <button type="button" onClick={sendWaMessage} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 cursor-pointer">
                <Send className="w-4 h-4"/>
                <span>Buka WhatsApp Sekarang</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUICK PREVIEW & PRINT SPK FISIK MODAL */}
      {quickSpkWo && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4 no-print">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-4 sm:p-6 space-y-4 shadow-2xl max-h-[95vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <Printer className="w-5 h-5 text-cyan-600" />
                <div>
                  <h3 className="font-black text-slate-900 text-base">Cetak SPK Fisik Kertas A4 ({quickSpkWo.id})</h3>
                  <p className="text-xs text-slate-500">Pratinjau sebelum cetak langsung ke printer fisik yang terhubung</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQuickSpkWo(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>

            <div className="bg-slate-100 p-4 sm:p-6 rounded-2xl flex justify-center overflow-x-auto">
              <SpkDocumentA4
                ref={quickSpkSheetRef}
                selectedWo={quickSpkWo}
                cust={customers.find((c: any) => c.id === quickSpkWo.customerId)}
                unit={units.find((u: any) => u.id === quickSpkWo.unitId)}
                tech={technicians.find((t: any) => t.id === quickSpkWo.technicianId)}
                helper={technicians.find((t: any) => t.id === quickSpkWo.helperId)}
                companySettings={companySettings}
                formatIDR={formatIDR}
                units={units}
                customers={customers}
                serviceTypes={serviceTypes}
                id={`quick-spk-sheet-${quickSpkWo.id}`}
              />
            </div>

            <div className="pt-2 flex flex-wrap justify-between items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowPrinterGuide(true)}
                className="px-3.5 py-2 rounded-xl border border-cyan-300 bg-cyan-50 hover:bg-cyan-100 text-cyan-900 font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 text-cyan-700"/>
                <span>Panduan Printer</span>
              </button>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setQuickSpkWo(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-100 cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetEl = quickSpkSheetRef.current || document.getElementById(`quick-spk-sheet-${quickSpkWo.id}`);
                    if (targetEl) {
                      showToast(`Mengirim SPK ${quickSpkWo.id} ke printer fisik...`, 'info');
                      printPhysicalDocument(targetEl as HTMLElement, {
                        title: `SPK-${quickSpkWo.id}`,
                        paperSize: 'A4',
                        orientation: 'portrait',
                        bodyClass: 'printing-spk-a4'
                      });
                    } else {
                      window.print();
                    }
                  }}
                  className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-cyan-400"/>
                  <span>Cetak SPK Fisik Sekarang</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* On-demand synchronous printing is handled directly via printReactDocument */}

      {/* MODAL PANDUAN CETAK PRINTER FISIK */}
      <PrinterGuideModal
        isOpen={showPrinterGuide}
        onClose={() => setShowPrinterGuide(false)}
        docType="SPK"
      />
    </div>
  );
}

// ==========================================
// 9. SERVICE HISTORY VIEW (With Rating & Admin Manual Delete)
// ==========================================
function ServiceHistoryView({
  workOrders,
  setWorkOrders,
  customers,
  units,
  technicians,
  formatIDR,
  showToast,
  role = 'Admin',
  invoices = [],
  setInvoices = null,
  whatsappTemplates = [],
  companySettings = {},
  serviceTypes = []
}: any) {
  const [selectedWo, setSelectedWo] = useState<any>(null);
  const [showRatingModal, setShowRatingModal] = useState(false);
  const [ratingVal, setRatingVal] = useState(5);
  const [reviewVal, setReviewVal] = useState('');

  // WhatsApp Review Request Modal State
  const [showWaReviewModal, setShowWaReviewModal] = useState(false);
  const [activeWoForWaReview, setActiveWoForWaReview] = useState<any>(null);
  const [selectedReviewTemplateId, setSelectedReviewTemplateId] = useState('');
  const [customReviewMessage, setCustomReviewMessage] = useState('');
  const [copiedReviewMsg, setCopiedReviewMsg] = useState(false);

  // Quick Print SPK & Invoice Modal states for History
  const [historyPrintSpkWo, setHistoryPrintSpkWo] = useState<any>(null);
  const [historyPrintInv, setHistoryPrintInv] = useState<any>(null);
  const [showPrinterGuide, setShowPrinterGuide] = useState(false);
  const historySpkSheetRef = useRef<HTMLDivElement>(null);
  const historyInvSheetRef = useRef<HTMLDivElement>(null);

  // Search Query State (Nama Pelanggan atau Nomor WO)
  const [searchQuery, setSearchQuery] = useState('');

  // Manual Delete state for Admin
  const [woToDelete, setWoToDelete] = useState<any>(null);
  const [deleteLinkedInvoice, setDeleteLinkedInvoice] = useState(true);

  const customersById = useMemo(() => {
    const map = new Map<string, any>();
    (customers || []).forEach((c: any) => map.set(c.id, c));
    return map;
  }, [customers]);

  const completedWos = useMemo(
    () => (workOrders || []).filter((w: any) => w.status === 'Selesai'),
    [workOrders]
  );

  const filteredCompletedWos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return completedWos;
    return completedWos.filter((wo: any) => {
      const cust = customersById.get(wo.customerId);
      const woIdStr = String(wo.id || '').toLowerCase();
      const custNameStr = String(cust?.name || '').toLowerCase();
      return woIdStr.includes(q) || custNameStr.includes(q);
    });
  }, [completedWos, customersById, searchQuery]);

  const buildReviewMessage = (wo: any, template: any) => {
    if (!wo || !template) return '';
    const cust = customers.find((c: any) => c.id === wo.customerId);
    const tech = technicians.find((t: any) => t.id === wo.technicianId);
    const uObj = units.find((u: any) => u.id === wo.unitId);
    const jobs = wo.jobTypes && wo.jobTypes.length > 0 ? wo.jobTypes.join(', ') : (wo.jobType || 'Servis AC');

    let unitNames = '';
    if (wo.units && wo.units.length > 0) {
      unitNames = wo.units.map((uItem: any) => {
        const found = units.find((u: any) => u.id === uItem.unitId);
        return found ? `${found.brand} (${found.location || found.pk})` : uItem.unitId;
      }).join(', ');
    } else if (uObj) {
      unitNames = `${uObj.brand} (${uObj.model || uObj.location})`;
    } else {
      unitNames = 'Unit AC Pelanggan';
    }

    const linkedInv = invoices.find((inv: any) => inv.woId === wo.id);
    const rawMsg = template.content
      .replace(/\[NAMA_PELANGGAN\]/g, cust?.name || 'Pelanggan')
      .replace(/\[JENIS_JASA\]/g, jobs)
      .replace(/\[NAMA_TEKNISI\]/g, tech?.name || 'Teknisi Coolpro AC')
      .replace(/\[MEREK_UNIT\]/g, unitNames)
      .replace(/\[LOKASI_UNIT\]/g, uObj?.location || (cust?.address ? 'Alamat Pelanggan' : 'Lokasi Unit'))
      .replace(/\[TANGGAL\]/g, wo.scheduleDate || '')
      .replace(/\[JAM_MULAI\]/g, wo.startTime || '')
      .replace(/\[TOTAL_BIAYA\]/g, new Intl.NumberFormat('id-ID').format(wo.totalCost || wo.serviceFee || 0))
      .replace(/\[NOMOR_WO\]/g, wo.id || '')
      .replace(/\[NOMOR_INVOICE\]/g, linkedInv?.id || `INV-2026-${wo.id?.replace('WO-', '') || ''}`)
      .replace(/\[STATUS_INVOICE\]/g, linkedInv?.status || (wo.status === 'Selesai' ? 'Lunas' : 'Belum Lunas'))
      .replace(/\[ALAMAT_PELANGGAN\]/g, cust?.address || '');
    return applyPaymentTemplateVars(rawMsg, linkedInv?.paymentMethod || wo.paymentMethod, companySettings);
  };

  const handleOpenWaReviewModal = (wo: any) => {
    setActiveWoForWaReview(wo);
    const defaultTmp = whatsappTemplates.find((t: any) => t.id === 'TMP-05') ||
      whatsappTemplates.find((t: any) => t.title?.toLowerCase().includes('penilaian')) ||
      whatsappTemplates[0];
    const tId = defaultTmp?.id || '';
    setSelectedReviewTemplateId(tId);

    if (defaultTmp) {
      setCustomReviewMessage(buildReviewMessage(wo, defaultTmp));
    } else {
      setCustomReviewMessage('');
    }
    setCopiedReviewMsg(false);
    setShowWaReviewModal(true);
  };

  const handleSelectReviewTemplate = (templateId: string) => {
    setSelectedReviewTemplateId(templateId);
    const tmp = whatsappTemplates.find((t: any) => t.id === templateId);
    if (tmp && activeWoForWaReview) {
      setCustomReviewMessage(buildReviewMessage(activeWoForWaReview, tmp));
    }
  };

  const handleSendWaReview = () => {
    if (!activeWoForWaReview) return;
    const cust = customers.find((c: any) => c.id === activeWoForWaReview.customerId);
    if (!cust) {
      showToast('Data pelanggan tidak ditemukan!', 'error');
      return;
    }
    const rawPhone = cust.whatsapp || cust.phone;
    if (!rawPhone) {
      showToast('Pelanggan belum memiliki nomor telepon / WhatsApp!', 'error');
      return;
    }
    const cleanPhone = formatWhatsAppNumber(rawPhone);
    const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(customReviewMessage)}`;
    window.open(waUrl, '_blank');
    setShowWaReviewModal(false);
    showToast(`Membuka WhatsApp untuk mengirim permintaan penilaian ke ${cust.name}...`);
  };

  const handleCopyReviewMessage = () => {
    if (!customReviewMessage) return;
    try {
      navigator.clipboard.writeText(customReviewMessage);
      setCopiedReviewMsg(true);
      showToast('Pesan WhatsApp permintaan penilaian berhasil disalin!');
      setTimeout(() => setCopiedReviewMsg(false), 3000);
    } catch (e) {
      showToast('Gagal menyalin teks ke clipboard.', 'error');
    }
  };

  const handleSaveRating = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedWo) return;

    setWorkOrders(workOrders.map((w: any) => {
      if (w.id === selectedWo.id) {
        return {
          ...w,
          rating: Number(ratingVal),
          customerReview: reviewVal
        };
      }
      return w;
    }));

    setSelectedWo({
      ...selectedWo,
      rating: Number(ratingVal),
      customerReview: reviewVal
    });

    setShowRatingModal(false);
    showToast('Penilaian & kepuasan pelanggan berhasil disimpan!');
  };

  const executeDeleteHistoryWo = () => {
    if (!woToDelete) return;
    const targetId = woToDelete.id;

    setWorkOrders((prev: any[]) => prev.filter(w => w.id !== targetId));

    if (deleteLinkedInvoice && setInvoices) {
      setInvoices((prev: any[]) => prev.filter(inv => inv.woId !== targetId));
    }

    if (selectedWo?.id === targetId) {
      setSelectedWo(null);
    }

    showToast(`Work Order ${targetId} berhasil dihapus secara manual oleh Admin!`, 'info');
    setWoToDelete(null);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Riwayat Servis Detail & Kepuasan Pelanggan</h2>
        <p className="text-xs text-slate-500">Pilih riwayat pekerjaan selesai untuk memeriksa rincian pengerjaan, foto laporan, penilaian kepuasan, atau hapus manual oleh admin.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 max-h-[600px] overflow-y-auto">
          <div className="space-y-2.5 sticky top-0 bg-white pb-2 border-b border-slate-100 z-10">
            <h3 className="font-bold text-slate-900 text-sm">
              Daftar Servis Selesai ({filteredCompletedWos.length}{searchQuery.trim() ? ` dari ${completedWos.length}` : ''})
            </h3>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari Nama Pelanggan atau Nomor WO..."
                className="w-full bg-slate-50 border border-slate-200 pl-9 pr-8 py-2 rounded-xl text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-cyan-500 focus:bg-white transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  title="Hapus pencarian"
                >
                  <XCircle className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {filteredCompletedWos.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-xs text-slate-500">
                {searchQuery.trim()
                  ? `Tidak ada riwayat servis untuk "${searchQuery}".`
                  : 'Belum ada riwayat servis yang selesai.'}
              </p>
              {searchQuery.trim() && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold cursor-pointer"
                >
                  Reset Pencarian
                </button>
              )}
            </div>
          ) : (
            filteredCompletedWos.map((wo: any) => {
              const cust = customersById.get(wo.customerId);
              const jobTypesStr = wo.jobTypes ? wo.jobTypes.join(', ') : (wo.jobType || '-');
              return (
                <div 
                  key={wo.id}
                  onClick={() => setSelectedWo(wo)}
                  className={`p-3.5 rounded-xl border transition-all cursor-pointer ${selectedWo?.id === wo.id ? 'bg-cyan-50 border-cyan-500 shadow-sm' : 'bg-slate-50 border-slate-200 hover:bg-slate-100'}`}
                >
                  <div className="flex justify-between items-start">
                    <span className="text-[10px] font-mono font-bold text-cyan-700">{wo.id}</span>
                    <span className="text-[10px] font-mono text-slate-500">{wo.scheduleDate}</span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-sm mt-1">{jobTypesStr}</h4>
                  <p className="text-xs text-slate-600 mt-0.5">Pelanggan: {cust?.name}</p>
                  {wo.units && wo.units.length > 1 && (
                    <span className="inline-block mt-1 text-[9.5px] font-bold text-cyan-800 bg-cyan-100 px-2 py-0.5 rounded border border-cyan-200">
                      {wo.units.length} Unit AC
                    </span>
                  )}
                  {wo.rating > 0 && (
                    <div className="flex items-center space-x-1 mt-2 text-amber-500">
                      {[...Array(wo.rating)].map((_, i) => <Star key={i} className="w-3.5 h-3.5 fill-current"/>)}
                    </div>
                  )}
                  <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[10px] text-slate-400">
                      {wo.rating > 0 ? `Rating: ${wo.rating}/5` : 'Belum dinilai'}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleOpenWaReviewModal(wo);
                      }}
                      className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-[10.5px] font-bold shadow-xs flex items-center space-x-1 cursor-pointer transition-all"
                      title="Kirim Pesan WhatsApp Permintaan Penilaian"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>Kirim WA</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
          {selectedWo ? (
            <div className="space-y-6">
              <div className="flex justify-between items-start pb-4 border-b border-slate-200">
                <div>
                  <span className="text-xs font-mono font-bold text-cyan-700 bg-cyan-50 px-2.5 py-1 rounded">{selectedWo.id}</span>
                  <h3 className="text-xl font-black text-slate-900 mt-1">{selectedWo.jobTypes ? selectedWo.jobTypes.join(', ') : selectedWo.jobType}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Tanggal Pengerjaan: <b>{selectedWo.scheduleDate} ({selectedWo.startTime} - {selectedWo.endTime} WIB)</b></p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenWaReviewModal(selectedWo)}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center space-x-1.5 shadow-sm cursor-pointer transition-all"
                    title="Kirim Permintaan Penilaian & Kepuasan Pelanggan ke WhatsApp"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Kirim WA Penilaian</span>
                  </button>
                  <button onClick={() => {
                    setRatingVal(selectedWo.rating || 5);
                    setReviewVal(selectedWo.customerReview || '');
                    setShowRatingModal(true);
                  }} className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-xl text-xs flex items-center space-x-1 shadow-sm cursor-pointer">
                    <Star className="w-3.5 h-3.5 fill-current"/>
                    <span>{selectedWo.rating ? 'Edit Penilaian' : 'Beri Penilaian'}</span>
                  </button>

                  {/* Tombol Cetak SPK Selesai Fisik */}
                  <button
                    type="button"
                    onClick={() => {
                      const woCust = customers.find((c: any) => c.id === selectedWo.customerId);
                      const woUnit = units.find((u: any) => u.id === selectedWo.unitId);
                      const woTech = technicians.find((t: any) => t.id === selectedWo.technicianId);
                      const woHelper = technicians.find((t: any) => t.id === selectedWo.helperId);
                      showToast(`Membuka dialog cetak otomatis SPK ${selectedWo.id}...`, 'info');
                      printReactDocument(
                        <SpkDocumentA4
                          selectedWo={selectedWo}
                          cust={woCust}
                          unit={woUnit}
                          tech={woTech}
                          helper={woHelper}
                          companySettings={companySettings}
                          formatIDR={formatIDR}
                          units={units}
                          customers={customers}
                          serviceTypes={serviceTypes}
                        />,
                        {
                          title: `SPK-${selectedWo.id}-${woCust?.name || 'Customer'}`,
                          paperSize: 'A4',
                          orientation: 'portrait',
                          bodyClass: 'printing-spk-a4'
                        }
                      );
                    }}
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-cyan-400 font-bold rounded-xl text-xs flex items-center space-x-1 shadow-sm cursor-pointer transition-all"
                    title="Cetak Otomatis SPK Fisik Kertas A4 ke Printer"
                  >
                    <Printer className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Cetak SPK</span>
                  </button>

                  {/* Tombol Cetak Invoice Fisik */}
                  <button
                    type="button"
                    onClick={() => {
                      const woCust = customers.find((c: any) => c.id === selectedWo.customerId);
                      const woUnit = units.find((u: any) => u.id === selectedWo.unitId);
                      const linkedInv = invoices.find((i: any) => i.woId === selectedWo.id);
                      const invObj = linkedInv || {
                        id: `INV-2026-${selectedWo.id.replace('WO-', '')}`,
                        woId: selectedWo.id,
                        customerId: selectedWo.customerId,
                        date: selectedWo.scheduleDate || '2026-10-25',
                        dueDate: selectedWo.scheduleDate || '2026-10-25',
                        subtotal: selectedWo.serviceFee || 0,
                        partsFee: selectedWo.partsFee || 0,
                        discount: selectedWo.discount || 0,
                        discountsApplied: selectedWo.discountsApplied || [],
                        total: selectedWo.totalCost || 0,
                        status: 'Lunas',
                        paymentMethod: 'Transfer BCA'
                      };
                      showToast(`Membuka dialog cetak otomatis Invoice ${selectedWo.id}...`, 'info');
                      printReactDocument(
                        <InvoiceDocumentA5Landscape
                          invoice={invObj}
                          customer={woCust}
                          workOrder={selectedWo}
                          unit={woUnit}
                          companySettings={companySettings}
                          formatIDR={formatIDR}
                          units={units}
                          customers={customers}
                          workOrders={workOrders}
                          technicians={technicians}
                        />,
                        {
                          title: `Invoice-${selectedWo.id}`,
                          paperSize: 'A5',
                          orientation: 'landscape',
                          bodyClass: 'printing-invoice-a5'
                        }
                      );
                    }}
                    className="px-3 py-1.5 bg-cyan-700 hover:bg-cyan-800 text-white font-bold rounded-xl text-xs flex items-center space-x-1 shadow-sm cursor-pointer transition-all"
                    title="Cetak Otomatis Invoice Fisik A5 Lanskap ke Printer"
                  >
                    <FileText className="w-3.5 h-3.5 text-cyan-200" />
                    <span>Cetak Invoice</span>
                  </button>

                  <span className="text-xs bg-emerald-100 text-emerald-800 px-3 py-1 rounded-full font-bold">Selesai</span>
                  {/* Manual Delete Button for Admin */}
                  {(role === 'Manager' || role === 'Admin') && (
                    <button
                      type="button"
                      onClick={() => setWoToDelete(selectedWo)}
                      className="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-600 rounded-xl border border-rose-200 shadow-sm transition-all flex items-center space-x-1 text-xs font-bold cursor-pointer"
                      title="Hapus Work Order Selesai Ini Secara Manual (Admin)"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Hapus WO</span>
                    </button>
                  )}
                </div>
              </div>

              {selectedWo.rating > 0 && (
                <div className="bg-amber-50 p-4 rounded-2xl border border-amber-200 space-y-1">
                  <div className="flex items-center space-x-1 text-amber-500">
                    {[...Array(selectedWo.rating)].map((_, i) => <Star key={i} className="w-4 h-4 fill-current"/>)}
                    <span className="text-xs font-bold text-amber-900 ml-2">Penilaian Kepuasan Pelanggan ({selectedWo.rating}/5 Bintang)</span>
                  </div>
                  <p className="text-xs text-amber-800 italic">"{selectedWo.customerReview || 'Tidak ada ulasan tertulis.'}"</p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex justify-between items-center">
                    <p className="font-bold text-slate-900 text-sm">Informasi Pelanggan & Unit AC</p>
                    {selectedWo.units && selectedWo.units.length > 1 && (
                      <span className="text-[10px] bg-cyan-100 text-cyan-800 font-bold px-2 py-0.5 rounded-full border border-cyan-200">
                        {selectedWo.units.length} Unit Dikerjakan
                      </span>
                    )}
                  </div>
                  <p className="text-slate-600">Pelanggan: <b>{customers.find((c: any) => c.id === selectedWo.customerId)?.name}</b></p>
                  <p className="text-slate-600">Teknisi: <b>{technicians.find((t: any) => t.id === selectedWo.technicianId)?.name}</b></p>

                  {/* Multi-unit or single-unit list */}
                  {selectedWo.units && selectedWo.units.length > 0 ? (
                    <div className="pt-2 border-t border-slate-200 space-y-1.5">
                      <p className="font-bold text-slate-700 text-xs">Rincian Unit & Pekerjaan:</p>
                      {selectedWo.units.map((uItem: any, idx: number) => {
                        const uObj = units.find((u: any) => u.id === uItem.unitId);
                        const srvList = uItem.serviceNames && uItem.serviceNames.length > 0
                          ? uItem.serviceNames.join(', ')
                          : (selectedWo.jobTypes?.join(', ') || selectedWo.jobType || '-');
                        return (
                          <div key={idx} className="bg-white p-2.5 rounded-lg border border-slate-200 text-xs flex justify-between items-start">
                            <div>
                              <span className="font-bold text-slate-900">{idx + 1}. {uObj ? `${uObj.brand} ${uObj.model ? `(${uObj.model})` : ''}` : uItem.unitId}</span>
                              <span className="text-slate-500 text-[11px] block">{uObj?.location || 'Ruangan'} • {uObj?.pk || '1 PK'} ({uObj?.type || 'Split Wall'})</span>
                              <span className="text-cyan-700 font-semibold text-[11px] block mt-0.5">Layanan: {srvList}</span>
                              {uItem.notes && <span className="text-slate-400 text-[10px] italic block">Ket: {uItem.notes}</span>}
                            </div>
                            <span className="font-bold text-slate-800 shrink-0 ml-2">{formatIDR(uItem.serviceFee || 0)}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-slate-600">Unit AC: <b>{units.find((u: any) => u.id === selectedWo.unitId)?.brand} ({units.find((u: any) => u.id === selectedWo.unitId)?.location})</b></p>
                  )}
                </div>

                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-1.5">
                  <p className="font-bold text-slate-900 text-sm">Biaya & Keuangan</p>
                  <p className="text-slate-600">Biaya Jasa: {formatIDR(selectedWo.serviceFee)}</p>
                  <p className="text-slate-600">Biaya Sparepart: {formatIDR(selectedWo.partsFee || 0)}</p>
                  {Number(selectedWo.discount) > 0 && (
                    <div className="text-emerald-700 font-medium text-xs pt-1 border-t border-dashed border-slate-200 space-y-0.5">
                      <div className="flex justify-between">
                        <span>Potongan Diskon{selectedWo.discountsApplied?.length > 1 ? ` (${selectedWo.discountsApplied.length} Kupon)` : ''}:</span>
                        <span className="font-bold">-{formatIDR(selectedWo.discount)}</span>
                      </div>
                      {selectedWo.discountsApplied && selectedWo.discountsApplied.length > 1 && (
                        <div className="text-[10.5px] text-slate-500 pl-1 space-y-0.5">
                          {selectedWo.discountsApplied.map((d: any, dIdx: number) => (
                            <div key={dIdx} className="flex justify-between">
                              <span>• [{d.code}] {d.name}:</span>
                              <span>-{formatIDR(d.amount)}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <p className="text-slate-900 font-bold pt-1 border-t border-slate-200">Total Biaya: {formatIDR(selectedWo.totalCost)}</p>
                </div>
              </div>

              <div className="space-y-4 text-xs">
                <div className="bg-amber-50/70 p-4 rounded-xl border border-amber-200 space-y-1">
                  <p className="font-bold text-amber-900 text-sm">Keluhan Pelanggan:</p>
                  <p className="text-amber-800">{selectedWo.complaint || 'Tidak ada keluhan khusus.'}</p>
                </div>
                <div className="bg-blue-50/70 p-4 rounded-xl border border-blue-200 space-y-1">
                  <p className="font-bold text-blue-900 text-sm">Hasil Pemeriksaan & Diagnosis Teknisi:</p>
                  <p className="text-blue-800">{selectedWo.diagnosis || 'Pemeriksaan standar selesai dengan baik.'}</p>
                </div>
                <div className="bg-emerald-50/70 p-4 rounded-xl border border-emerald-200 space-y-1">
                  <p className="font-bold text-emerald-900 text-sm">Tindakan Perbaikan & Catatan Teknisi:</p>
                  <p className="text-emerald-800">{selectedWo.action || selectedWo.techNotes || 'Pekerjaan diselesaikan sesuai standar operasional.'}</p>
                </div>

                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                  <p className="font-bold text-slate-900 text-sm flex items-center space-x-1.5">
                    <Camera className="w-4 h-4 text-cyan-600"/>
                    <span>Dokumentasi Foto Sebelum & Sesudah Pengerjaan</span>
                  </p>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-[11px] font-bold text-slate-500 mb-1">Foto Sebelum (Before):</p>
                      {selectedWo.beforePhoto ? (
                        <img src={selectedWo.beforePhoto} alt="Before" className="w-full h-32 object-cover rounded-xl border border-slate-300 shadow-sm"/>
                      ) : (
                        <div className="w-full h-32 bg-slate-200 rounded-xl flex items-center justify-center text-slate-400 text-[11px] italic">Tidak ada foto</div>
                      )}
                    </div>
                    <div>
                      <p className="text-[11px] font-bold text-slate-500 mb-1">Foto Sesudah (After):</p>
                      {selectedWo.afterPhoto ? (
                        <img src={selectedWo.afterPhoto} alt="After" className="w-full h-32 object-cover rounded-xl border border-slate-300 shadow-sm"/>
                      ) : (
                        <div className="w-full h-32 bg-slate-200 rounded-xl flex items-center justify-center text-slate-400 text-[11px] italic">Tidak ada foto</div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-16 text-center space-y-2">
              <CheckCircle2 className="w-12 h-12 text-slate-300 mx-auto"/>
              <p className="text-slate-700 font-bold">Pilih salah satu riwayat servis di sebelah kiri untuk melihat detail lengkap pengerjaan.</p>
            </div>
          )}
        </div>
      </div>

      {/* Manual Delete Confirmation Modal for Admin in History */}
      {woToDelete && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-rose-200">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 border border-rose-200">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base sm:text-lg">Konfirmasi Hapus Work Order</h3>
                  <p className="text-xs text-rose-600 font-semibold">Tindakan Manual Otorisasi Admin</p>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setWoToDelete(null)} 
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>

            {/* WO Details Summary */}
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs space-y-2.5">
              <div className="flex justify-between items-center border-b border-slate-200 pb-2">
                <span className="font-mono font-bold text-cyan-700 text-sm">{woToDelete.id}</span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                  {woToDelete.status}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-slate-700">
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Pelanggan</span>
                  <span className="font-bold text-slate-900">{customers.find((c: any) => c.id === woToDelete.customerId)?.name || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Unit AC</span>
                  <span className="font-medium text-slate-800">
                    {(() => {
                      const u = units.find((item: any) => item.id === woToDelete.unitId);
                      return u ? `${u.brand} (${u.location})` : '-';
                    })()}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Teknisi Bertugas</span>
                  <span className="font-medium text-slate-800">{technicians.find((t: any) => t.id === woToDelete.technicianId)?.name || '-'}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">Jadwal Servis</span>
                  <span className="font-medium text-slate-800">{woToDelete.scheduleDate} ({woToDelete.startTime} - {woToDelete.endTime})</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 flex justify-between items-center text-xs">
                <span className="text-slate-500">Total Biaya:</span>
                <span className="font-black text-slate-900 text-sm">{formatIDR(woToDelete.totalCost || woToDelete.serviceFee)}</span>
              </div>
            </div>

            {/* Linked Invoice Option */}
            {(() => {
              const linkedInvoice = invoices?.find((inv: any) => inv.woId === woToDelete.id);
              if (!linkedInvoice) return null;
              return (
                <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl flex items-start space-x-2.5">
                  <input
                    type="checkbox"
                    id="deleteLinkedInvHistory"
                    checked={deleteLinkedInvoice}
                    onChange={e => setDeleteLinkedInvoice(e.target.checked)}
                    className="mt-0.5 rounded text-rose-600 focus:ring-rose-500 w-4 h-4 cursor-pointer"
                  />
                  <label htmlFor="deleteLinkedInvHistory" className="text-xs text-amber-950 font-medium cursor-pointer">
                    <span className="font-bold block">Hapus juga Invoice Tagihan Terkait ({linkedInvoice.id})</span>
                    <span className="text-[11px] text-amber-800">
                      Total tagihan: {formatIDR(linkedInvoice.total)} (Status: {linkedInvoice.status}).
                    </span>
                  </label>
                </div>
              );
            })()}

            {/* Warning Alert */}
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-900 flex items-start space-x-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Apakah Anda yakin ingin menghapus Work Order ini?</p>
                <p className="text-[11px] text-rose-700 mt-0.5">
                  Tindakan ini dilakukan oleh Admin dan bersifat permanen. Riwayat servis ini akan dihapus dari sistem.
                </p>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="pt-2 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setWoToDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={executeDeleteHistoryWo}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus Work Order</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {showRatingModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveRating} className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <h3 className="font-black text-slate-900 text-lg">Penilaian & Kepuasan Pelanggan</h3>
              <button type="button" onClick={() => setShowRatingModal(false)} className="text-slate-400 hover:text-slate-600"><XCircle className="w-6 h-6"/></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Rating Bintang (1 - 5) *</label>
                <div className="flex space-x-2 py-1">
                  {[1, 2, 3, 4, 5].map((num) => (
                    <button
                      type="button"
                      key={num}
                      onClick={() => setRatingVal(num)}
                      className={`p-2 rounded-xl border flex items-center space-x-1 font-bold ${ratingVal >= num ? 'bg-amber-50 border-amber-400 text-amber-600' : 'bg-slate-50 border-slate-200 text-slate-400'}`}
                    >
                      <Star className={`w-4 h-4 ${ratingVal >= num ? 'fill-current' : ''}`}/>
                      <span>{num}</span>
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Ulasan / Testimoni Pelanggan</label>
                <textarea rows={3} value={reviewVal} onChange={e => setReviewVal(e.target.value)} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500" placeholder="Tuliskan ulasan atau feedback pelanggan..."></textarea>
              </div>
            </div>
            <div className="pt-2 flex justify-end space-x-2">
              <button type="button" onClick={() => setShowRatingModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-xl font-bold text-xs shadow-md">Simpan Penilaian</button>
            </div>
          </form>
        </div>
      )}

      {/* WhatsApp Customer Review Request Modal */}
      {showWaReviewModal && activeWoForWaReview && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex justify-between items-start pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 border border-emerald-200">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base sm:text-lg">Kirim Permintaan Penilaian via WhatsApp</h3>
                  <p className="text-xs text-slate-500">Kirim template evaluasi kepuasan pelanggan langsung ke WhatsApp resmi.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWaReviewModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>

            {/* Customer & WO Info */}
            {(() => {
              const cust = customers.find((c: any) => c.id === activeWoForWaReview.customerId);
              const tech = technicians.find((t: any) => t.id === activeWoForWaReview.technicianId);
              const uObj = units.find((u: any) => u.id === activeWoForWaReview.unitId);
              return (
                <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-2xl p-3.5 text-xs space-y-2">
                  <div className="flex justify-between items-center border-b border-emerald-200/60 pb-1.5">
                    <span className="font-mono font-bold text-emerald-900 text-xs">{activeWoForWaReview.id}</span>
                    <span className="text-[11px] font-bold text-emerald-800 bg-white px-2 py-0.5 rounded border border-emerald-200">
                      Selesai ({activeWoForWaReview.scheduleDate})
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-slate-800">
                    <div>
                      <span className="text-slate-500 text-[10px] uppercase font-bold block">Pelanggan</span>
                      <span className="font-bold text-slate-900">{cust?.name || '-'}</span>
                      <span className="text-[11px] text-emerald-700 font-mono block mt-0.5">
                        WA: {cust?.whatsapp || cust?.phone || '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 text-[10px] uppercase font-bold block">Teknisi & Unit AC</span>
                      <span className="font-bold text-slate-900">{tech?.name || '-'}</span>
                      <span className="text-[11px] text-slate-600 block mt-0.5">
                        {uObj ? `${uObj.brand} (${uObj.location || 'Unit'})` : '-'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Template Selector & Editor */}
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Pilih Template dari Template WA & Penilaian</label>
                <select
                  value={selectedReviewTemplateId}
                  onChange={e => handleSelectReviewTemplate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500 cursor-pointer"
                >
                  {whatsappTemplates.map((t: any) => (
                    <option key={t.id} value={t.id}>
                      [{t.id}] {t.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="font-bold text-slate-700 block">
                    Pesan yang Akan Dikirim (Dapat Disesuaikan):
                  </label>
                  <button
                    type="button"
                    onClick={handleCopyReviewMessage}
                    className="text-[11px] text-cyan-700 hover:text-cyan-800 font-bold flex items-center space-x-1 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedReviewMsg ? 'Tersalin!' : 'Salin Teks'}</span>
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={customReviewMessage}
                  onChange={e => setCustomReviewMessage(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 p-3 rounded-xl font-medium text-slate-800 text-xs focus:outline-none focus:border-emerald-500 focus:bg-white leading-relaxed"
                  placeholder="Isi pesan WhatsApp permintaan penilaian..."
                />
                <p className="text-[10.5px] text-slate-400 mt-1 italic">
                  * Parameter seperti nama pelanggan, teknisi, unit AC, dan jasa telah diisi secara otomatis dari template.
                </p>
              </div>
            </div>

            {/* Actions */}
            <div className="pt-2 flex items-center justify-end space-x-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowWaReviewModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSendWaReview}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 cursor-pointer transition-all"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Buka WhatsApp Sekarang</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CETAK SPK SELESAI */}
      {historyPrintSpkWo && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4 no-print">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-4 sm:p-6 space-y-4 shadow-2xl max-h-[95vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <Printer className="w-5 h-5 text-cyan-600" />
                <div>
                  <h3 className="font-black text-slate-900 text-base">Cetak SPK Fisik Selesai ({historyPrintSpkWo.id})</h3>
                  <p className="text-xs text-slate-500">Pratinjau lembar SPK A4 siap cetak ke printer fisik</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHistoryPrintSpkWo(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>

            <div className="bg-slate-100 p-4 sm:p-6 rounded-2xl flex justify-center overflow-x-auto">
              <SpkDocumentA4
                ref={historySpkSheetRef}
                selectedWo={historyPrintSpkWo}
                cust={customers.find((c: any) => c.id === historyPrintSpkWo.customerId)}
                unit={units.find((u: any) => u.id === historyPrintSpkWo.unitId)}
                tech={technicians.find((t: any) => t.id === historyPrintSpkWo.technicianId)}
                helper={technicians.find((t: any) => t.id === historyPrintSpkWo.helperId)}
                companySettings={companySettings}
                formatIDR={formatIDR}
                units={units}
                customers={customers}
                serviceTypes={serviceTypes}
                id={`history-spk-sheet-${historyPrintSpkWo.id}`}
              />
            </div>

            <div className="pt-2 flex flex-wrap justify-between items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowPrinterGuide(true)}
                className="px-3.5 py-2 rounded-xl border border-cyan-300 bg-cyan-50 hover:bg-cyan-100 text-cyan-900 font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 text-cyan-700"/>
                <span>Panduan Printer</span>
              </button>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setHistoryPrintSpkWo(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-100 cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetEl = historySpkSheetRef.current || document.getElementById(`history-spk-sheet-${historyPrintSpkWo.id}`);
                    if (targetEl) {
                      showToast(`Mengirim SPK ${historyPrintSpkWo.id} ke printer fisik...`, 'info');
                      printPhysicalDocument(targetEl as HTMLElement, {
                        title: `SPK-${historyPrintSpkWo.id}`,
                        paperSize: 'A4',
                        orientation: 'portrait',
                        bodyClass: 'printing-spk-a4'
                      });
                    } else {
                      window.print();
                    }
                  }}
                  className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-cyan-400"/>
                  <span>Cetak SPK Fisik Sekarang</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CETAK INVOICE SELESAI */}
      {historyPrintInv && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4 no-print">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-4 sm:p-6 space-y-4 shadow-2xl max-h-[95vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <Printer className="w-5 h-5 text-cyan-600" />
                <div>
                  <h3 className="font-black text-slate-900 text-base">Cetak Invoice Fisik ({historyPrintInv.id})</h3>
                  <p className="text-xs text-slate-500">Pratinjau lembar Invoice siap cetak ke printer fisik</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHistoryPrintInv(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>

            <div className="bg-slate-100 p-4 sm:p-6 rounded-2xl flex justify-center overflow-x-auto">
              <InvoiceDocumentA5Landscape
                ref={historyInvSheetRef}
                invoice={historyPrintInv}
                customer={customers.find((c: any) => c.id === historyPrintInv.customerId)}
                workOrder={workOrders.find((w: any) => w.id === historyPrintInv.woId)}
                unit={units.find((u: any) => u.id === (workOrders.find((w: any) => w.id === historyPrintInv.woId)?.unitId))}
                companySettings={companySettings}
                formatIDR={formatIDR}
                units={units}
                customers={customers}
                workOrders={workOrders}
                technicians={technicians}
              />
            </div>

            <div className="pt-2 flex flex-wrap justify-between items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowPrinterGuide(true)}
                className="px-3.5 py-2 rounded-xl border border-cyan-300 bg-cyan-50 hover:bg-cyan-100 text-cyan-900 font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 text-cyan-700"/>
                <span>Panduan Printer</span>
              </button>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setHistoryPrintInv(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-100 cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const targetEl = historyInvSheetRef.current || document.getElementById(`invoice-a5-sheet-${historyPrintInv.id}`);
                    if (targetEl) {
                      showToast(`Mengirim Invoice ${historyPrintInv.id} ke printer fisik...`, 'info');
                      printPhysicalDocument(targetEl as HTMLElement, {
                        title: `Invoice-${historyPrintInv.id}`,
                        paperSize: 'A5',
                        orientation: 'landscape',
                        bodyClass: 'printing-invoice-a5'
                      });
                    } else {
                      window.print();
                    }
                  }}
                  className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-cyan-400"/>
                  <span>Cetak Invoice Sekarang</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* On-demand synchronous printing is handled directly via printReactDocument */}

      {/* MODAL PANDUAN CETAK PRINTER FISIK */}
      <PrinterGuideModal
        isOpen={showPrinterGuide}
        onClose={() => setShowPrinterGuide(false)}
        docType="SPK"
      />
    </div>
  );
}

// ==========================================
// 10. PHYSICAL DOCUMENT PRINTER ENGINE & SPK MANAGER VIEW
// ==========================================
interface PrintDocOptions {
  title?: string;
  paperSize?: 'A4' | 'A5';
  orientation?: 'portrait' | 'landscape';
  bodyClass?: string;
}

/**
 * Universal Physical Printer Driver
 * Connects directly and automatically to any physical printer (Epson, Canon, HP, Brother, POS, WiFi, Bluetooth).
 * Uses a clean DOM portal mounted on document.body and invokes window.print() SYNCHRONOUSLY
 * within the active user gesture tick so the browser's native print window opens automatically and immediately!
 */
function printPhysicalDocument(elementOrId: HTMLElement | string | null | undefined, options: PrintDocOptions = {}) {
  const {
    title = 'Dokumen Coolpro AC Jakarta',
    paperSize = 'A4',
    orientation = 'portrait',
    bodyClass = ''
  } = options;

  let sourceEl: HTMLElement | null = null;
  if (typeof elementOrId === 'string') {
    sourceEl = document.getElementById(elementOrId) || document.querySelector(elementOrId);
  } else if (elementOrId) {
    sourceEl = elementOrId;
  }

  if (!sourceEl) {
    console.error('Target print element not found:', elementOrId);
    window.print();
    return;
  }

  // 1. Get or create the dedicated print portal on document.body
  const portalId = 'coolpro-direct-print-portal';
  let portal = document.getElementById(portalId);
  if (!portal) {
    portal = document.createElement('div');
    portal.id = portalId;
    document.body.appendChild(portal);
  }

  // 2. Clone the target document into the portal
  portal.innerHTML = '';
  const clone = sourceEl.cloneNode(true) as HTMLElement;
  clone.style.display = 'block';
  clone.style.visibility = 'visible';
  clone.style.margin = '0 auto';
  portal.appendChild(clone);

  // 3. Inject dynamic @page rule for paper size and orientation
  const styleRuleId = 'coolpro-dynamic-page-rule';
  let styleEl = document.getElementById(styleRuleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleRuleId;
    document.head.appendChild(styleEl);
  }
  const pageMargin = paperSize === 'A5' ? '4mm' : '6mm';
  styleEl.textContent = `
    @media print {
      @page {
        size: ${paperSize} ${orientation} !important;
        margin: ${pageMargin} !important;
      }
    }
  `;

  // 4. Update document title so print spooler names the document correctly
  const originalTitle = document.title;
  document.title = title;

  // 5. Activate print mode class on document.body
  document.body.classList.add('printing-active');
  if (bodyClass) {
    document.body.classList.add(bodyClass);
  }

  // 6. Cleanup function
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.body.classList.remove('printing-active');
    if (bodyClass) {
      document.body.classList.remove(bodyClass);
    }
    if (portal) {
      portal.innerHTML = '';
    }
    if (styleEl) {
      try { styleEl.remove(); } catch (_) {}
    }
    document.title = originalTitle;
  };

  window.addEventListener('afterprint', cleanup, { once: true });

  // 7. Invoke window.print() SYNCHRONOUSLY within the user click gesture!
  // This guarantees Chrome and all browsers NEVER block or suppress the print dialog!
  try {
    window.print();
  } catch (err) {
    console.error('Print trigger error:', err);
  } finally {
    // Fallback cleanup in case afterprint is not supported or delayed
    setTimeout(cleanup, 2000);
  }
}

// Synchronous on-demand React document printer:
// Renders ONLY the single clicked document offscreen via flushSync + clones into the print portal,
// eliminating thousands of hidden pre-rendered DOM nodes while preserving instant 1-click printing!
let offscreenPrintHost: HTMLDivElement | null = null;
let offscreenPrintRoot: ReturnType<typeof createRoot> | null = null;

function printReactDocument(element: React.ReactElement, options: PrintDocOptions = {}) {
  if (!offscreenPrintHost) {
    offscreenPrintHost = document.createElement('div');
    offscreenPrintHost.id = 'coolpro-offscreen-print-host';
    offscreenPrintHost.style.position = 'fixed';
    offscreenPrintHost.style.left = '-99999px';
    offscreenPrintHost.style.top = '0';
    offscreenPrintHost.style.pointerEvents = 'none';
    offscreenPrintHost.style.visibility = 'hidden';
    offscreenPrintHost.setAttribute('aria-hidden', 'true');
    document.body.appendChild(offscreenPrintHost);
    offscreenPrintRoot = createRoot(offscreenPrintHost);
  }

  flushSync(() => {
    offscreenPrintRoot!.render(element);
  });

  const renderedEl = (offscreenPrintHost.firstElementChild as HTMLElement) || offscreenPrintHost;
  printPhysicalDocument(renderedEl, options);

  // Clear offscreen tree after cloning into #coolpro-direct-print-portal
  setTimeout(() => {
    if (offscreenPrintRoot) {
      offscreenPrintRoot.render(null);
    }
  }, 0);
}

function PrinterGuideModal({ isOpen, onClose, docType = 'SPK' }: { isOpen: boolean; onClose: () => void; docType?: 'SPK' | 'Invoice' }) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4 no-print">
      <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 space-y-4 shadow-2xl border border-slate-200">
        <div className="flex justify-between items-start pb-3 border-b border-slate-200">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-100 text-cyan-800 flex items-center justify-center font-bold">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-slate-900 text-base">Panduan Cetak Printer Fisik</h3>
              <p className="text-xs text-slate-500">Koneksi langsung ke printer fisik (Epson, Canon, HP, Brother, POS, WiFi/USB)</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer">
            <XCircle className="w-6 h-6" />
          </button>
        </div>

        <div className="space-y-3 text-xs text-slate-700">
          <div className="bg-cyan-50 border border-cyan-200 rounded-2xl p-3.5 space-y-2">
            <p className="font-bold text-cyan-900 text-sm flex items-center space-x-1.5">
              <CheckCircle2 className="w-4 h-4 text-cyan-700 shrink-0" />
              <span>Langkah Praktis Cetak Fisik:</span>
            </p>
            <ol className="list-decimal list-inside space-y-1.5 text-slate-700 text-xs pl-1 leading-relaxed">
              <li>Pastikan kabel USB printer terhubung atau printer WiFi/Bluetooth dalam status <b>Ready / Online</b>.</li>
              <li>Klik tombol <b>Cetak SPK Fisik (A4)</b> atau <b>Cetak Fisik A5 / A4</b> pada aplikasi.</li>
              <li>Pada jendela cetak komputer yang muncul, pilih nama printer Anda pada kolom <b>Destination (Tujuan)</b>.</li>
              <li className="bg-white p-2 rounded-lg border border-cyan-300 font-medium text-cyan-950">
                <span className="font-bold text-cyan-800">Penting:</span> Buka menu <b>More settings (Setelan lainnya)</b> lalu <span className="underline decoration-cyan-500 font-bold">CENTANG "Background graphics" (Grafik latar belakang)</span> agar warna badge, border garansi, logo, dan stempel tercetak utuh.
              </li>
              <li>
                Ukuran Kertas: Pilih <b>{docType === 'SPK' ? 'A4 (Potret)' : 'A5 (Lanskap) atau A4'}</b>. Margin pilih <b>Default / Minimum</b>.
              </li>
              <li>Klik <b>Print / Cetak</b> untuk memulai pencetakan fisik ke kertas.</li>
            </ol>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              <span className="font-bold text-slate-900 block text-[11px]">Format SPK Fisik</span>
              <span className="text-[10px] text-slate-500 block">Kertas A4 Potret (210×297mm). Lembar tanda tangan persetujuan garansi sesuai Work Order & teknisi.</span>
            </div>
            <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              <span className="font-bold text-slate-900 block text-[11px]">Format Invoice Fisik</span>
              <span className="text-[10px] text-slate-500 block">Kertas A5 Lanskap (210×148mm) atau A4. Stempel lunas & rekening transfer resmi.</span>
            </div>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-md cursor-pointer"
          >
            Mengerti & Siap Cetak
          </button>
        </div>
      </div>
    </div>
  );
}

const getSpkWarrantyLabel = (workOrder: any, serviceTypes: any[] = []) => {
  const rawWarranty = workOrder?.warranty ?? workOrder?.warrantyLabel;
  const rawWarrantyText = typeof rawWarranty === 'string' ? rawWarranty.trim().toLowerCase() : '';
  const explicitlyNoWarranty = ['tanpa', 'tidak ada', 'tidak termasuk', 'no warranty', 'non-garansi'].some(term => rawWarrantyText.includes(term));
  const hasSavedDays = workOrder?.warrantyDays !== undefined && workOrder?.warrantyDays !== null && workOrder?.warrantyDays !== '';
  let warrantyDays = hasSavedDays && Number.isFinite(Number(workOrder.warrantyDays))
    ? Math.max(0, Number(workOrder.warrantyDays))
    : null;

  if (warrantyDays === null && rawWarranty !== undefined && rawWarranty !== null && !explicitlyNoWarranty) {
    const warrantyMatch = String(rawWarranty).match(/\d+/);
    if (warrantyMatch) warrantyDays = Number(warrantyMatch[0]);
  }
  if (explicitlyNoWarranty || warrantyDays === 0) return 'Tidak termasuk garansi / sesuai ketentuan layanan';

  if (warrantyDays === null && workOrder?.warrantyExpiry && workOrder?.scheduleDate) {
    const start = new Date(`${workOrder.scheduleDate}T00:00:00`);
    const expiry = new Date(`${workOrder.warrantyExpiry}T00:00:00`);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(expiry.getTime())) {
      warrantyDays = Math.max(0, Math.ceil((expiry.getTime() - start.getTime()) / 86400000));
    }
  }
  if (warrantyDays === null) {
    const serviceNames = Array.isArray(workOrder?.jobTypes) ? workOrder.jobTypes : [workOrder?.jobType].filter(Boolean);
    const defaults = serviceNames
      .map((name: string) => serviceTypes.find((service: any) => service.name === name)?.warrantyDays)
      .filter((days: any) => days !== undefined && days !== null && Number.isFinite(Number(days)))
      .map(Number);
    warrantyDays = defaults.length ? Math.max(...defaults) : 14;
  }
  if (warrantyDays <= 0) return 'Tidak termasuk garansi / sesuai ketentuan layanan';
  return `Sudah termasuk Garansi Layanan ${warrantyDays} Hari${workOrder?.warrantyExpiry ? ` (s/d ${workOrder.warrantyExpiry})` : ''}`;
};

const SpkDocumentA4 = React.forwardRef<HTMLDivElement, {
  selectedWo: any;
  cust: any;
  unit: any;
  tech: any;
  helper: any;
  companySettings: any;
  formatIDR?: (n: number) => string;
  id?: string;
  units?: any[];
  customers?: any[];
  serviceTypes?: any[];
}>(({ selectedWo, cust, unit, tech, helper, companySettings, formatIDR, id, units, customers, serviceTypes }, ref) => {
  if (!selectedWo) return null;

  const effectiveCust = cust || (customers?.find((c: any) => c.id === selectedWo?.customerId));
  const effectiveUnit = unit 
    || (units?.find((u: any) => u.id === selectedWo?.unitId))
    || (units?.find((u: any) => u.customerId === (effectiveCust?.id || selectedWo?.customerId)))
    || null;

  const jobTypesStr = selectedWo.jobTypes ? selectedWo.jobTypes.join(', ') : (selectedWo.jobType || '-');
  const warrantyLabel = getSpkWarrantyLabel(selectedWo, serviceTypes);

  return (
    <div
      ref={ref}
      id={id || `spk-paper-${selectedWo.id}`}
      className="spk-a4-sheet bg-white text-slate-900 border border-slate-300 shadow-2xl mx-auto p-8 max-w-[210mm] w-full text-xs font-sans space-y-4 print:shadow-none print:border-none print:p-0 print:m-0"
    >
      {/* KOP SURAT RESMI COOLPRO AC */}
      <div className="flex items-center justify-between pb-3 border-b-2 border-slate-900 gap-4">
        <div className="flex items-center space-x-3.5">
          {companySettings?.logoUrl ? (
            <div className="w-16 h-16 rounded-xl border border-slate-300 p-1 bg-white shrink-0 flex items-center justify-center overflow-hidden shadow-sm">
              <img
                src={companySettings.logoUrl}
                alt={companySettings.name || 'Logo'}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : (
            <div className="bg-slate-900 p-2.5 rounded-xl text-cyan-400 print:bg-white print:text-slate-900 print:border print:border-slate-800 shrink-0">
              <Wrench className="w-8 h-8" />
            </div>
          )}
          <div>
            <h1 className="text-xl font-black uppercase tracking-wider text-slate-900">{companySettings.name || 'COOLPRO AC JAKARTA'}</h1>
            <p className="text-[11px] font-bold text-cyan-800 print:text-slate-700">Spesialis Servis, Perawatan, Perbaikan & Instalasi AC Profesional</p>
            <p className="text-[10px] text-slate-600 mt-0.5">{companySettings.address || 'Jl. Gatot Subroto No. 45, Setiabudi'}, {companySettings.city || 'Jakarta Selatan'}</p>
          </div>
        </div>
        <div className="text-right text-[10px] text-slate-600 space-y-0.5 shrink-0 border-l border-slate-300 pl-4 hidden sm:block print:block">
          <p><span className="font-bold">Telp:</span> {companySettings.phone || '021-55512345'}</p>
          <p><span className="font-bold">WhatsApp:</span> {companySettings.whatsapp || '081199887766'}</p>
          <p><span className="font-bold">Email:</span> {companySettings.email || 'support@coolprojakarta.com'}</p>
        </div>
      </div>

      {/* JUDUL DOKUMEN & IDENTITAS SPK */}
      <div className="text-center py-0.5">
        <h2 className="text-base font-black tracking-widest uppercase text-slate-900 border-b border-slate-400 inline-block px-6 pb-0.5">
          SURAT PERINTAH KERJA (SPK)
        </h2>
        <div className="flex items-center justify-center space-x-4 text-[10px] text-slate-600 mt-1 font-mono">
          <span><b className="text-slate-800">NO. SPK:</b> <span className="text-cyan-800 font-bold">{selectedWo.id}</span></span>
          <span>•</span>
          <span><b className="text-slate-800">TANGGAL:</b> {selectedWo.scheduleDate}</span>
          <span>•</span>
          <span><b className="text-slate-800">WAKTU:</b> {selectedWo.startTime} - {selectedWo.endTime} WIB</span>
        </div>
      </div>

      {/* TABEL DATA PELANGGAN & UNIT AC */}
      {selectedWo.units && selectedWo.units.length > 1 ? (
        <div className="space-y-3">
          {/* Identitas Customer Full Width */}
          <div className="border border-slate-300 rounded-lg p-3 bg-slate-50/60 print:bg-white text-[11px] space-y-1">
            <p className="font-bold text-[10px] uppercase tracking-wider text-slate-600 border-b border-slate-200 pb-0.5">
              A. IDENTITAS CUSTOMER / PELANGGAN
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
              <div>
                <span className="text-slate-500 block text-[10px]">Nama Customer</span>
                <span className="font-bold text-slate-900">{effectiveCust?.name || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">No. Telp / WhatsApp</span>
                <span className="font-medium text-slate-900">{effectiveCust?.phone || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">Alamat Lengkap</span>
                <span className="text-slate-800 truncate block">{effectiveCust?.address || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">Kecamatan / Kota</span>
                <span className="text-slate-800">{effectiveCust?.district || '-'}, {effectiveCust?.city || 'Jakarta'}</span>
              </div>
            </div>
          </div>

          {/* Rincian Spesifikasi Unit AC & Layanan Per Unit (Multi-Unit Table) */}
          <div className="border border-slate-300 rounded-lg p-3 bg-slate-50/60 print:bg-white space-y-2 text-[11px]">
            <div className="flex justify-between items-center border-b border-slate-200 pb-1">
              <p className="font-bold text-[10px] uppercase tracking-wider text-slate-700">
                B. RINCIAN SPESIFIKASI UNIT AC & PEKERJAAN JASA ({selectedWo.units.length} UNIT)
              </p>
              <span className="text-[9.5px] font-bold text-cyan-800 bg-cyan-100 px-2 py-0.5 rounded border border-cyan-200">
                Layanan Multi-Unit
              </span>
            </div>
            <table className="w-full text-left text-[10.5px] border-collapse">
              <thead>
                <tr className="bg-slate-200/80 text-slate-800 uppercase font-bold text-[9px] tracking-wider border-b border-slate-300">
                  <th className="py-1 px-2 text-center w-7 border-r border-slate-300">No</th>
                  <th className="py-1 px-2.5 border-r border-slate-300">Unit AC (Merek & Lokasi)</th>
                  <th className="py-1 px-2 text-center w-20 border-r border-slate-300">Kapasitas</th>
                  <th className="py-1 px-2.5 border-r border-slate-300">Layanan / Pekerjaan Dipilih</th>
                  <th className="py-1 px-2.5 text-right w-28">Biaya Jasa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {selectedWo.units.map((uItem: any, idx: number) => {
                  const uObj = units?.find((u: any) => u.id === uItem.unitId) || null;
                  const srvNames = uItem.serviceNames && uItem.serviceNames.length > 0
                    ? uItem.serviceNames
                    : (selectedWo.jobTypes || [selectedWo.jobType || 'Cuci AC']);
                  return (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="py-1.5 px-2 text-center font-bold text-slate-600 border-r border-slate-200">{idx + 1}</td>
                      <td className="py-1.5 px-2.5 border-r border-slate-200">
                        <span className="font-bold text-slate-900 block">{uObj ? `${uObj.brand} ${uObj.model ? `(${uObj.model})` : ''}` : (uItem.unitId || 'AC Unit')}</span>
                        <span className="text-[9.5px] text-slate-500 block">Lokasi: {uObj?.location || 'Ruangan'} {uObj?.serialNo ? `• SN: ${uObj.serialNo}` : ''}</span>
                      </td>
                      <td className="py-1.5 px-2 text-center font-medium text-slate-800 border-r border-slate-200">
                        {uObj?.pk || '1 PK'}
                        <span className="text-[8.5px] text-slate-500 block">({uObj?.type || 'Split Wall'})</span>
                      </td>
                      <td className="py-1.5 px-2.5 border-r border-slate-200">
                        <div className="flex flex-wrap gap-1">
                          {srvNames.map((sName: string, sIdx: number) => (
                            <span key={sIdx} className="bg-cyan-50 border border-cyan-200 text-cyan-800 px-1.5 py-0.2 rounded text-[9.5px] font-semibold">
                              {sName}
                            </span>
                          ))}
                        </div>
                        {uItem.notes && <p className="text-[8.5px] text-slate-500 italic mt-0.5">Catatan: {uItem.notes}</p>}
                      </td>
                      <td className="py-1.5 px-2.5 text-right font-bold text-slate-900">
                        {formatIDR ? formatIDR(uItem.serviceFee || 0) : `Rp ${(uItem.serviceFee || 0).toLocaleString('id-ID')}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 border border-slate-300 rounded-lg p-3 bg-slate-50/60 print:bg-white text-[11px]">
          <div className="space-y-1">
            <p className="font-bold text-[10px] uppercase tracking-wider text-slate-600 border-b border-slate-200 pb-0.5">
              A. IDENTITAS CUSTOMER / PELANGGAN
            </p>
            <div className="grid grid-cols-3 gap-0.5 pt-0.5">
              <span className="text-slate-500">Nama Customer</span>
              <span className="col-span-2 font-bold text-slate-900">: {effectiveCust?.name || '-'}</span>
              <span className="text-slate-500">No. Telp / WA</span>
              <span className="col-span-2 font-medium text-slate-900">: {effectiveCust?.phone || '-'}</span>
              <span className="text-slate-500">Alamat Lengkap</span>
              <span className="col-span-2 text-slate-800">: {effectiveCust?.address || '-'}</span>
              <span className="text-slate-500">Kec. / Kota</span>
              <span className="col-span-2 text-slate-800">: {effectiveCust?.district || '-'}, {effectiveCust?.city || 'Jakarta'}</span>
            </div>
          </div>
          <div className="space-y-1 border-l border-slate-300 pl-3">
            <p className="font-bold text-[10px] uppercase tracking-wider text-slate-600 border-b border-slate-200 pb-0.5">
              B. SPESIFIKASI UNIT AC
            </p>
            <div className="grid grid-cols-3 gap-0.5 pt-0.5">
              <span className="text-slate-500">Merek / Model</span>
              <span className="col-span-2 font-bold text-slate-900">: {effectiveUnit ? `${effectiveUnit.brand || '-'} ${effectiveUnit.model ? `(${effectiveUnit.model})` : ''}` : '-'}</span>
              <span className="text-slate-500">Kapasitas (PK)</span>
              <span className="col-span-2 font-semibold text-slate-900">: {effectiveUnit ? `${effectiveUnit.pk || '-'} (${effectiveUnit.type || 'Split Wall'})` : '-'}</span>
              <span className="text-slate-500">Lokasi Pasang</span>
              <span className="col-span-2 text-slate-800">: {effectiveUnit?.location || '-'}</span>
              <span className="text-slate-500">No. Seri Unit</span>
              <span className="col-span-2 font-mono text-slate-700">: {effectiveUnit?.serialNo || '-'}</span>
            </div>
          </div>
        </div>
      )}

      {/* URAIAN PEKERJAAN & TIM PELAKSANA */}
      <div className="border border-slate-300 rounded-lg p-3 space-y-2 text-[11px]">
        <p className="font-bold text-[10px] uppercase tracking-wider text-slate-600 border-b border-slate-200 pb-0.5">
          C. URAIAN PEKERJAAN & TIM PELAKSANA
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-semibold">Jenis Pekerjaan / Layanan Jasa:</span>
            <span className="font-black text-slate-900 text-xs bg-slate-100 px-2 py-0.5 rounded inline-block mt-0.5 border border-slate-200">
              {jobTypesStr}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-semibold">Tim Teknisi & Helper Coolpro AC:</span>
            <p className="font-bold text-slate-900">Teknisi Utama: {tech?.name || '-'} ({tech?.phone || '-'})</p>
            <p className="text-slate-700">Helper / Asisten: {helper ? `${helper.name} (${helper.phone || '-'})` : 'Tanpa Helper (Teknisi Mandiri)'}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-1 border-t border-slate-200 pt-1.5 text-[10px]">
          <span className="font-semibold uppercase text-slate-500">Garansi Layanan</span>
          <span className="font-bold text-slate-900">{warrantyLabel}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-200">
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-semibold">Keluhan Awal Customer:</span>
            <p className="text-slate-800 italic mt-0.5 bg-slate-50 p-1.5 rounded border border-slate-200">
              "{selectedWo.complaint || 'Pemeriksaan / Perawatan berkala rutin standar'}"
            </p>
          </div>
          <div>
            <span className="text-slate-500 block text-[10px] uppercase font-semibold">Hasil Pemeriksaan / Diagnosa Awal:</span>
            <p className="text-slate-800 mt-0.5 bg-slate-50 p-1.5 rounded border border-slate-200">
              {selectedWo.diagnosis || 'Pemeriksaan awal di lokasi pelanggan sesuai SOP.'}
            </p>
          </div>
        </div>
        <div className="pt-1.5 border-t border-slate-200 text-xs space-y-1">
          {Number(selectedWo.discount) > 0 ? (
            <>
              <div className="flex justify-between text-slate-600 text-[11px]">
                <span>Estimasi Biaya Awal (Subtotal):</span>
                <span className="font-semibold text-slate-800">
                  {formatIDR((selectedWo.serviceFee || 0) + (selectedWo.partsFee || 0))}
                </span>
              </div>
              <div className="flex justify-between text-emerald-700 text-[11px] font-semibold">
                <span className="flex items-center space-x-1">
                  <span>Potongan Promo / Diskon{selectedWo.discountsApplied?.length > 1 ? ` (${selectedWo.discountsApplied.length} Kupon: ${selectedWo.discountsApplied.map((d: any) => d.code).join(' + ')})` : (selectedWo.discountCode ? ` (${selectedWo.discountCode})` : '')}:</span>
                </span>
                <span>-{formatIDR(selectedWo.discount)}</span>
              </div>
              <div className="flex justify-between items-center pt-1 border-t border-slate-200">
                <span className="font-bold text-slate-900">Estimasi Total Biaya Jasa Servis:</span>
                <span className="font-black text-cyan-800 text-sm">
                  {formatIDR(selectedWo.totalCost || selectedWo.serviceFee)}
                </span>
              </div>
            </>
          ) : (
            <div className="flex justify-between items-center">
              <span className="text-slate-600">Estimasi Total Biaya Jasa Servis:</span>
              <span className="font-black text-slate-900 text-sm">
                {formatIDR ? formatIDR(selectedWo.totalCost || selectedWo.serviceFee) : `Rp ${(selectedWo.totalCost || selectedWo.serviceFee || 0).toLocaleString('id-ID')}`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* KETENTUAN PEKERJAAN (Exact text as requested) */}
      <div className="border border-slate-300 rounded-lg p-3 bg-slate-50/80 print:bg-white space-y-1.5">
        <h4 className="font-black text-slate-900 text-[10.5px] uppercase tracking-wider border-b border-slate-200 pb-0.5 text-cyan-950">
          KETENTUAN PEKERJAAN
        </h4>
        <div className="space-y-0.5 text-[10px] text-slate-800 leading-relaxed">
          <p className="flex items-start">
            <span className="mr-1.5 font-bold">•</span>
            <span>Pekerjaan dilaksanakan sesuai uraian pekerjaan yang tercantum dalam SPK ini.</span>
          </p>
          <p className="flex items-start">
            <span className="mr-1.5 font-bold">•</span>
            <span>Apabila ditemukan kerusakan atau pekerjaan tambahan di luar SPK, teknisi akan menginformasikan terlebih dahulu kepada customer.</span>
          </p>
          <p className="flex items-start">
            <span className="mr-1.5 font-bold">•</span>
            <span>Pekerjaan tambahan hanya dilakukan setelah mendapat persetujuan customer.</span>
          </p>
          <p className="flex items-start">
            <span className="mr-1.5 font-bold">•</span>
            <span>Setelah pekerjaan selesai, unit akan diperiksa dan diuji bersama customer.</span>
          </p>
          <p className="flex items-start">
            <span className="mr-1.5 font-bold">•</span>
            <span>Komponen/part yang perlu diganti karena kerusakan tidak termasuk dalam harga jasa dan akan dikonfirmasikan terlebih dahulu kepada customer.</span>
          </p>
          <p className="flex items-start font-bold text-slate-900">
            <span className="mr-1.5 font-bold">•</span>
            <span>{warrantyLabel}</span>
          </p>
        </div>
      </div>

      {/* PERSETUJUAN (Exact text as requested) */}
      <div className="border border-slate-800 rounded-lg p-2.5 bg-white space-y-1">
        <h4 className="font-black text-slate-900 text-[10.5px] uppercase tracking-wider">
          PERSETUJUAN
        </h4>
        <div className="space-y-0.5 text-[10px] text-slate-800 leading-relaxed">
          <p className="flex items-start">
            <span className="mr-1.5 font-bold">-</span>
            <span>Dengan ditandatanganinya SPK ini, customer menyatakan telah mengetahui dan menyetujui pekerjaan yang dilaksanakan oleh CoolproAC.</span>
          </p>
          <p className="flex items-start font-bold text-rose-800">
            <span className="mr-1.5 font-bold">-</span>
            <span>Garansi Hangus Jika SPK Ini tidak di simpan selama masa Garansi</span>
          </p>
        </div>
      </div>

      {/* KOLOM TANDA TANGAN FISIK (Customer & Teknisi) */}
      <div className="pt-2">
        <div className="grid grid-cols-2 gap-8 text-center text-[10.5px]">
          <div className="space-y-1">
            <p className="font-bold text-slate-800 uppercase tracking-wide">Pemberi Tugas / Customer</p>
            <p className="text-[9.5px] text-slate-400">Telah memeriksa dan menyetujui pekerjaan</p>
            <div className="h-16 flex items-end justify-center">
              <div className="w-48 border-b-2 border-slate-800 border-dashed"></div>
            </div>
            <p className="font-bold text-slate-900 mt-1">( {cust?.name || 'Customer'} )</p>
            <p className="text-[9.5px] text-slate-500">Tgl: ......................................................</p>
          </div>

          <div className="space-y-1">
            <p className="font-bold text-slate-800 uppercase tracking-wide">Pelaksana Tugas / Coolpro AC</p>
            <p className="text-[9.5px] text-slate-400">Teknisi Bertanggung Jawab</p>
            <div className="h-16 flex items-end justify-center">
              <div className="w-48 border-b-2 border-slate-800 border-dashed"></div>
            </div>
            <p className="font-bold text-slate-900 mt-1">( {tech?.name || 'Teknisi Coolpro AC'} )</p>
            <p className="text-[9.5px] text-slate-500">Helper: {helper ? helper.name : '-'}</p>
          </div>
        </div>

        <div className="mt-3 pt-2 border-t border-slate-300 text-center text-[9px] text-slate-500">
          * Dokumen SPK Fisik Resmi Coolpro AC Jakarta | Lembar 1: Customer (Wajib disimpan selama masa garansi) | Lembar 2: Arsip Kantor
        </div>
      </div>
    </div>
  );
});

function SpkManagerView({ workOrders, customers, units, technicians, serviceTypes, companySettings, showToast, formatIDR }: any) {
  const [selectedWoId, setSelectedWoId] = useState(workOrders[0]?.id || '');
  const [showSpkModal, setShowSpkModal] = useState(false);
  const [showPrinterGuide, setShowPrinterGuide] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const spkSheetRef = useRef<HTMLDivElement>(null);
  const modalSpkRef = useRef<HTMLDivElement>(null);

  const selectedWo = workOrders.find((w: any) => w.id === selectedWoId) || workOrders[0];
  const cust = customers.find((c: any) => c.id === selectedWo?.customerId);
  const unit = units.find((u: any) => u.id === selectedWo?.unitId) || units.find((u: any) => u.customerId === cust?.id);
  const tech = technicians.find((t: any) => t.id === selectedWo?.technicianId);
  const helper = technicians.find((t: any) => t.id === selectedWo?.helperId);

  const handlePrint = () => {
    if (!selectedWo) {
      showToast('Pilih Work Order terlebih dahulu!', 'error');
      return;
    }

    const targetEl = (showSpkModal && modalSpkRef.current)
      ? modalSpkRef.current
      : (spkSheetRef.current || document.getElementById(`spk-paper-${selectedWo.id}`) || document.querySelector('.spk-a4-sheet'));

    if (targetEl) {
      showToast(`Membuka dialog cetak printer fisik untuk SPK ${selectedWo.id}... (Pastikan centang Grafik Latar Belakang)`, 'info');
      printPhysicalDocument(targetEl as HTMLElement, {
        title: `SPK-${selectedWo.id}-${cust?.name || 'Customer'}`,
        paperSize: 'A4',
        orientation: 'portrait',
        bodyClass: 'printing-spk-a4'
      });
    } else {
      window.print();
    }
  };

  const handleDownloadPdf = async () => {
    if (!selectedWo) {
      showToast('Pilih Work Order terlebih dahulu!', 'error');
      return;
    }

    setIsDownloadingPdf(true);
    showToast('Sedang membuat file PDF Surat Perintah Kerja (SPK) A4...');

    // Prioritaskan modal jika terbuka, lalu sheet utama di layar, atau selector class
    const targetEl = (showSpkModal && modalSpkRef.current)
      ? modalSpkRef.current
      : (spkSheetRef.current || document.getElementById(`spk-paper-${selectedWo.id}`) || document.querySelector('.spk-a4-sheet'));

    if (!targetEl) {
      showToast('Gagal memuat elemen dokumen SPK untuk konversi PDF.', 'error');
      setIsDownloadingPdf(false);
      return;
    }

    const styleSnapshots: Array<{ element: HTMLElement; cssText: string; scrollTop: number }> = [];
    try {
      let ancestor = targetEl.parentElement;
      while (ancestor && ancestor !== document.body) {
        const computedStyle = window.getComputedStyle(ancestor);
        const hasConstrainedOverflow = /(auto|hidden|scroll|clip)/.test(`${computedStyle.overflowX} ${computedStyle.overflowY}`);
        const hasMaxHeight = computedStyle.maxHeight !== 'none';
        const hasTransform = computedStyle.transform !== 'none';
        if (hasConstrainedOverflow || hasMaxHeight || hasTransform) {
          styleSnapshots.push({ element: ancestor, cssText: ancestor.style.cssText, scrollTop: ancestor.scrollTop });
          ancestor.style.overflow = 'visible';
          ancestor.style.maxHeight = 'none';
          ancestor.style.height = 'auto';
          ancestor.style.transform = 'none';
        }
        ancestor = ancestor.parentElement;
      }

      const captureElement = targetEl as HTMLElement;
      styleSnapshots.push({ element: captureElement, cssText: captureElement.style.cssText, scrollTop: captureElement.scrollTop });
      captureElement.style.width = '794px';
      captureElement.style.backgroundColor = '#ffffff';
      captureElement.style.transform = 'none';
      captureElement.scrollTop = 0;

      await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

      const imgData = await toPng(captureElement, {
        pixelRatio: 2,
        backgroundColor: '#ffffff',
        cacheBust: true,
      });

      const img = new Image();
      img.src = imgData;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Gagal memproses visual dokumen SPK'));
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pdfWidth = pdf.internal.pageSize.getWidth(); // 210mm
      const pdfHeight = pdf.internal.pageSize.getHeight(); // 297mm

      const pageMargin = 5;
      const availableWidth = pdfWidth - pageMargin * 2;
      const availableHeight = pdfHeight - pageMargin * 2;
      const naturalWidth = availableWidth;
      const naturalHeight = (img.naturalHeight * naturalWidth) / img.naturalWidth;
      const scale = Math.min(1, availableHeight / naturalHeight);
      const imgWidth = naturalWidth * scale;
      const imgHeight = naturalHeight * scale;
      pdf.addImage(imgData, 'PNG', (pdfWidth - imgWidth) / 2, (pdfHeight - imgHeight) / 2, imgWidth, imgHeight, undefined, 'FAST');

      const safeCustName = (cust?.name || 'Customer').replace(/[^a-zA-Z0-9]/g, '_');
      const filename = `SPK-${selectedWo.id}-${safeCustName}.pdf`;
      pdf.save(filename);

      showToast(`SPK berhasil diunduh sebagai file PDF: ${filename}`);
    } catch (err) {
      console.error('Error saat membuat PDF SPK:', err);
      showToast('Gagal render otomatis, membuka dialog cetak / simpan PDF...', 'error');
      window.print();
    } finally {
      styleSnapshots.reverse().forEach(({ element, cssText, scrollTop }) => {
        element.style.cssText = cssText;
        element.scrollTop = scrollTop;
      });
      setIsDownloadingPdf(false);
    }
  };

  const handleViewSpk = () => {
    setShowSpkModal(true);
  };

  return (
    <div className="space-y-6">
      {/* Header View */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Surat Perintah Kerja (SPK) Fisik - Format Kertas A4</h2>
          <p className="text-xs text-slate-500">Dokumen SPK cetak standar A4 menampilkan ketentuan pekerjaan dan garansi sesuai Work Order.</p>
        </div>
        <div className="flex items-center space-x-2">
          <span className="text-[11px] font-bold bg-cyan-100 text-cyan-800 px-3 py-1.5 rounded-xl border border-cyan-200">
            Ukuran Kertas: A4 (210mm × 297mm)
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 no-print">
        {/* Left Column: Work Order Picker */}
        <div className="lg:col-span-1 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 max-h-[750px] overflow-y-auto">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="font-bold text-slate-900 text-sm">Pilih Work Order</h3>
            <span className="text-[10px] text-slate-400 font-bold">{workOrders.length} WO</span>
          </div>

          <div className="space-y-2">
            {workOrders.map(wo => {
              const c = customers.find(x => x.id === wo.customerId);
              const u = units.find(x => x.id === wo.unitId) || units.find(x => x.customerId === c?.id);
              const jobTypesStr = wo.jobTypes ? wo.jobTypes.join(', ') : (wo.jobType || '-');
              const isSelected = selectedWoId === wo.id;

              return (
                <div 
                  key={wo.id}
                  onClick={() => setSelectedWoId(wo.id)}
                  className={`p-3 rounded-xl border transition-all cursor-pointer ${
                    isSelected ? 'bg-cyan-50 border-cyan-500 shadow-sm ring-1 ring-cyan-500/30' : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex justify-between items-start">
                    <span className="text-[10px] font-mono font-bold text-cyan-700">{wo.id}</span>
                    <span className={`text-[9px] px-2 py-0.5 rounded font-bold ${
                      wo.status === 'Selesai' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                    }`}>
                      {wo.status}
                    </span>
                  </div>
                  <h4 className="font-bold text-slate-900 text-xs mt-1 truncate">{jobTypesStr}</h4>
                  <p className="text-[11px] text-slate-600 mt-0.5 truncate">{c?.name || '-'}</p>
                  {wo.units && wo.units.length > 1 ? (
                    <p className="text-[10px] font-semibold text-cyan-800 mt-0.5 truncate">
                      {wo.units.length} Unit: {wo.units.map((ui: any) => units.find((x: any) => x.id === ui.unitId)?.brand || 'AC').join(', ')}
                    </p>
                  ) : u ? (
                    <p className="text-[10px] font-semibold text-cyan-800 mt-0.5 truncate">
                      Unit: {u.brand} {u.model ? `(${u.model})` : ''} • {u.location || u.type}
                    </p>
                  ) : null}
                  <p className="text-[10px] text-slate-400 mt-0.5 font-mono">{wo.scheduleDate}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Interactive A4 Paper Preview */}
        <div className="lg:col-span-3 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-mono font-bold text-cyan-700 bg-cyan-50 px-2 py-0.5 rounded">{selectedWo?.id}</span>
              <h3 className="font-black text-slate-900 text-sm mt-0.5">Pratinjau Lembar SPK Fisik (A4)</h3>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowPrinterGuide(true)}
                className="bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 px-3 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer"
                title="Buka panduan koneksi & setting cetak printer fisik"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-cyan-700"/>
                <span>Panduan Printer</span>
              </button>
              <button
                type="button"
                onClick={handleViewSpk}
                className="bg-slate-100 hover:bg-slate-200 text-slate-800 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5"/>
                <span>Lihat Layar Penuh</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-md transition-all cursor-pointer"
                title="Cetak langsung dokumen SPK A4 ke printer fisik"
              >
                <Printer className="w-3.5 h-3.5 text-cyan-400"/>
                <span>Cetak SPK Fisik (A4)</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={isDownloadingPdf}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-md transition-all cursor-pointer disabled:opacity-60"
              >
                {isDownloadingPdf ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5"/>
                )}
                <span>{isDownloadingPdf ? 'Mengunduh PDF...' : 'Simpan PDF (A4)'}</span>
              </button>
            </div>
          </div>

          {/* Desk Preview Holding the Physical A4 Document */}
          <div className="bg-slate-200/70 p-4 sm:p-8 rounded-3xl border border-slate-300 overflow-x-auto shadow-inner flex justify-center">
            <SpkDocumentA4
              ref={spkSheetRef}
              selectedWo={selectedWo}
              cust={cust}
              unit={unit}
              tech={tech}
              helper={helper}
              companySettings={companySettings}
              formatIDR={formatIDR}
              units={units}
              customers={customers}
              serviceTypes={serviceTypes}
              id={`spk-paper-${selectedWo?.id}`}
            />
          </div>
        </div>
      </div>

      {/* Print-Only Sheet (automatically picked up during window.print()) */}
      <div className="hidden print:block">
        <SpkDocumentA4
          selectedWo={selectedWo}
          cust={cust}
          unit={unit}
          tech={tech}
          helper={helper}
          companySettings={companySettings}
          formatIDR={formatIDR}
          units={units}
          customers={customers}
          serviceTypes={serviceTypes}
        />
      </div>

      {/* FULLSCREEN MODAL PREVIEW */}
      {showSpkModal && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-2 sm:p-4 no-print">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-4 sm:p-6 space-y-4 shadow-2xl max-h-[95vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <FileText className="w-5 h-5 text-cyan-600" />
                <h3 className="font-black text-slate-900 text-base">Pratinjau SPK Fisik Kertas A4</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSpkModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>

            <div className="bg-slate-100 p-4 sm:p-6 rounded-2xl flex justify-center overflow-x-auto">
              <SpkDocumentA4
                ref={modalSpkRef}
                selectedWo={selectedWo}
                cust={cust}
                unit={unit}
                tech={tech}
                helper={helper}
                companySettings={companySettings}
                formatIDR={formatIDR}
                units={units}
                customers={customers}
                serviceTypes={serviceTypes}
                id="modal-spk-sheet"
              />
            </div>

            <div className="pt-2 flex flex-wrap justify-between items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowPrinterGuide(true)}
                className="px-3.5 py-2 rounded-xl border border-cyan-300 bg-cyan-50 hover:bg-cyan-100 text-cyan-900 font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 text-cyan-700"/>
                <span>Panduan Printer Fisik</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSpkModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-100 cursor-pointer"
                >
                  Tutup Pratinjau
                </button>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="px-5 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4 text-cyan-400"/>
                  <span>Cetak SPK Fisik (A4)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={isDownloadingPdf}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 disabled:opacity-60 cursor-pointer"
                >
                  {isDownloadingPdf ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4"/>
                  )}
                  <span>{isDownloadingPdf ? 'Mengunduh PDF...' : 'Simpan PDF (A4)'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PANDUAN CETAK PRINTER FISIK */}
      <PrinterGuideModal
        isOpen={showPrinterGuide}
        onClose={() => setShowPrinterGuide(false)}
        docType="SPK"
      />
    </div>
  );
}


// ==========================================
// 11. WARRANTY MANAGEMENT VIEW
// ==========================================
function WarrantyView({ workOrders, setWorkOrders, customers, units, showToast }) {
  const [selectedWarranty, setSelectedWarranty] = useState(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editDays, setEditDays] = useState(30);

  const todayStr = '2026-10-25';
  const todayDate = new Date(todayStr);

  const warranties = workOrders
    .filter(w => w.status === 'Selesai')
    .map((wo, index) => {
      const cust = customers.find(c => c.id === wo.customerId);
      const unit = units.find(u => u.id === wo.unitId);
      
      const startDate = wo.scheduleDate || '2026-10-25';
      const startObj = new Date(startDate);
      
      const daysValid = (wo.warrantyDays !== undefined && wo.warrantyDays !== null && wo.warrantyDays !== '' && !Number.isNaN(Number(wo.warrantyDays)))
        ? Math.max(0, Number(wo.warrantyDays))
        : 30;
      const expiryObj = new Date(startObj);
      expiryObj.setDate(startObj.getDate() + daysValid);
      const expiryStr = expiryObj.toISOString().split('T')[0];

      const diffDays = Math.ceil((expiryObj.getTime() - todayDate.getTime()) / (1000 * 60 * 60 * 24));
      
      let status = 'Aktif';
      let badgeColor = 'bg-emerald-100 text-emerald-800';

      if (wo.warrantyUsed) {
        status = 'Sudah Digunakan (Claimed)';
        badgeColor = 'bg-purple-100 text-purple-800';
      } else if (diffDays < 0) {
        status = 'Sudah Tidak Berlaku (Expired)';
        badgeColor = 'bg-rose-100 text-rose-800';
      } else if (diffDays <= 15) {
        status = `Hampir Habis (${diffDays} hari lagi)`;
        badgeColor = 'bg-amber-100 text-amber-800';
      }

      const jobTypesStr = wo.jobTypes ? wo.jobTypes.join(', ') : (wo.jobType || '-');

      return {
        id: `GAR-${index + 101}`,
        woId: wo.id,
        jobType: jobTypesStr,
        customerName: cust?.name || '-',
        customerPhone: cust?.phone || '-',
        unitInfo: unit ? `${unit.brand} (${unit.model}, ${unit.location})` : '-',
        startDate,
        expiryDate: expiryStr,
        daysValid,
        daysRemaining: diffDays,
        status,
        badgeColor,
        isUsed: !!wo.warrantyUsed
      };
    });

  const activeCount = warranties.filter(w => w.status === 'Aktif' || w.status.includes('Hampir Habis')).length;
  const usedCount = warranties.filter(w => w.isUsed).length;
  const expiredCount = warranties.filter(w => w.status.includes('Expired')).length;

  const handleToggleWarrantyUsed = (woId) => {
    setWorkOrders(workOrders.map(w => {
      if (w.id === woId) {
        return { ...w, warrantyUsed: !w.warrantyUsed };
      }
      return w;
    }));
    showToast('Status penggunaan garansi berhasil diperbarui!');
    if (selectedWarranty) {
      setSelectedWarranty({ ...selectedWarranty, isUsed: !selectedWarranty.isUsed });
    }
  };

  const handleSaveEditWarranty = (e) => {
    e.preventDefault();
    if (!selectedWarranty) return;

    setWorkOrders(workOrders.map(w => {
      if (w.id === selectedWarranty.woId) {
        return { ...w, warrantyDays: Number(editDays) };
      }
      return w;
    }));

    setShowEditModal(false);
    showToast('Durasi masa garansi berhasil diperbarui!');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Manajemen Garansi Pengerjaan & Cuci AC</h2>
        <p className="text-xs text-slate-500">Pantau status garansi, detail jenis servis, klaim garansi, dan durasi masa berlaku.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Total Garansi Tercatat</p>
          <p className="text-2xl font-black text-slate-900">{warranties.length}</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Garansi Aktif</p>
          <p className="text-2xl font-black text-emerald-600">{activeCount}</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Garansi Digunakan (Claim)</p>
          <p className="text-2xl font-black text-purple-600">{usedCount}</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Garansi Berakhir / Habis</p>
          <p className="text-2xl font-black text-rose-600">{expiredCount}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3 max-h-[600px] overflow-y-auto">
          <h3 className="font-bold text-slate-900 text-sm">Daftar Garansi Servis</h3>
          {warranties.map(item => (
            <div 
              key={item.id}
              onClick={() => setSelectedWarranty(item)}
              className={`p-3.5 rounded-xl border transition-all cursor-pointer ${selectedWarranty?.id === item.id ? 'bg-cyan-50 border-cyan-500 shadow-sm' : 'bg-slate-50 border-slate-200 hover:bg-slate-100'}`}
            >
              <div className="flex justify-between items-start">
                <span className="text-[10px] font-mono font-bold text-cyan-700">{item.id}</span>
                <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${item.badgeColor}`}>{item.status}</span>
              </div>
              <h4 className="font-bold text-slate-900 text-sm mt-1">{item.jobType}</h4>
              <p className="text-xs text-slate-600 mt-0.5">{item.customerName}</p>
              <p className="text-[11px] font-mono text-slate-500 mt-1">Berlaku s.d {item.expiryDate} ({item.daysValid} Hari)</p>
            </div>
          ))}
        </div>

        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
          {selectedWarranty ? (
            <div className="space-y-6">
              <div className="flex justify-between items-start pb-4 border-b border-slate-200">
                <div>
                  <span className="text-xs font-mono font-bold text-cyan-700 bg-cyan-50 px-2.5 py-1 rounded">{selectedWarranty.id}</span>
                  <h3 className="text-xl font-black text-slate-900 mt-1">{selectedWarranty.jobType}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Referensi Work Order: <b>{selectedWarranty.woId}</b></p>
                </div>
                <div className="flex items-center space-x-2">
                  <button onClick={() => {
                    setEditDays(selectedWarranty.daysValid);
                    setShowEditModal(true);
                  }} className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs flex items-center space-x-1 shadow-sm">
                    <Edit2 className="w-3.5 h-3.5"/>
                    <span>Edit Durasi</span>
                  </button>
                  <button onClick={() => handleToggleWarrantyUsed(selectedWarranty.woId)} className={`px-3 py-1.5 font-bold rounded-xl text-xs shadow-sm ${selectedWarranty.isUsed ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-purple-600 hover:bg-purple-700 text-white'}`}>
                    {selectedWarranty.isUsed ? 'Tandai Belum Diklaim' : 'Tandai Sudah Diklaim'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-1.5">
                  <p className="font-bold text-slate-900 text-sm">Informasi Pelanggan & Unit</p>
                  <p className="text-slate-600">Pelanggan: <b>{selectedWarranty.customerName}</b></p>
                  <p className="text-slate-600">No. Telp: <b>{selectedWarranty.customerPhone}</b></p>
                  <p className="text-slate-600">Unit AC: <b>{selectedWarranty.unitInfo}</b></p>
                </div>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-1.5">
                  <p className="font-bold text-slate-900 text-sm">Masa Berlaku Garansi</p>
                  <p className="text-slate-600">Tanggal Servis: <b>{selectedWarranty.startDate}</b></p>
                  <p className="text-slate-600">Durasi Garansi: <b>{selectedWarranty.daysValid} Hari</b></p>
                  <p className="text-cyan-700 font-bold">Berakhir Pada: {selectedWarranty.expiryDate}</p>
                </div>
              </div>

              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                <p className="font-bold text-slate-900 text-sm">Status Garansi Saat Ini:</p>
                <span className={`inline-block px-3 py-1 rounded-full text-xs font-bold ${selectedWarranty.badgeColor}`}>
                  {selectedWarranty.status}
                </span>
                <p className="text-xs text-slate-500 pt-1">
                  {selectedWarranty.isUsed 
                    ? 'Catatan: Garansi untuk pengerjaan ini sudah pernah diklaim atau digunakan oleh pelanggan.' 
                    : 'Garansi aktif dan siap digunakan jika pelanggan mengajukan komplain atau klaim servis ulang sesuai jenis pekerjaan.'}
                </p>
              </div>
            </div>
          ) : (
            <div className="p-16 text-center space-y-2">
              <Shield className="w-12 h-12 text-slate-300 mx-auto"/>
              <p className="text-slate-700 font-bold">Pilih salah satu garansi di sebelah kiri untuk memeriksa detail dan mengedit durasinya.</p>
            </div>
          )}
        </div>
      </div>

      {showEditModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEditWarranty} className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <h3 className="font-black text-slate-900 text-base">Edit Durasi Garansi</h3>
              <button type="button" onClick={() => setShowEditModal(false)} className="text-slate-400 hover:text-slate-600"><XCircle className="w-6 h-6"/></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Masa Garansi (Hari) *</label>
                <input type="number" required value={editDays} onChange={e => setEditDays(Number(e.target.value))} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"/>
              </div>
            </div>
            <div className="pt-2 flex justify-end space-x-2">
              <button type="button" onClick={() => setShowEditModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs">Batal</button>
              <button type="submit" className="px-5 py-2 bg-cyan-600 text-white rounded-xl font-bold text-xs shadow-md">Simpan</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 12. INVENTORY VIEW (With Full CRUD: Tambah, Edit, Hapus Suku Cadang)
// ==========================================
function InventoryView({ inventory, setInventory, showToast, formatIDR }: any) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [showAddEditModal, setShowAddEditModal] = useState(false);
  const [editingItem, setEditingItem] = useState<any>(null);
  const [itemToDelete, setItemToDelete] = useState<any>(null);

  const [form, setForm] = useState({
    code: '',
    name: '',
    category: 'Sparepart',
    unit: 'Pcs',
    stock: 10,
    minStock: 3,
    buyPrice: 50000,
    sellPrice: 100000
  });

  // Metric Stats
  const totalItems = inventory.length;
  const totalPhysicalStock = inventory.reduce((acc: number, item: any) => acc + (Number(item.stock) || 0), 0);
  const totalAssetValue = inventory.reduce((acc: number, item: any) => acc + ((Number(item.stock) || 0) * (Number(item.buyPrice) || 0)), 0);
  const criticalItemsCount = inventory.filter((item: any) => (Number(item.stock) || 0) <= (Number(item.minStock) || 0)).length;

  const categories = ['ALL', 'AC Baru', 'AC Second', 'Freon', 'Sparepart', 'Elektrikal', 'Material'];

  const filteredInventory = inventory.filter((item: any) => {
    if (selectedCategory === 'CRITICAL') {
      if ((Number(item.stock) || 0) > (Number(item.minStock) || 0)) return false;
    } else if (selectedCategory !== 'ALL' && item.category !== selectedCategory) {
      return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchCode = item.code?.toLowerCase().includes(q);
      const matchName = item.name?.toLowerCase().includes(q);
      const matchCat = item.category?.toLowerCase().includes(q);
      return matchCode || matchName || matchCat;
    }
    return true;
  });

  const handleOpenAdd = () => {
    setEditingItem(null);
    const existingCodes = new Set(inventory.map((i: any) => String(i?.code || '').toUpperCase()));
    let nextCodeNum = inventory.length + 1;
    let generatedCode = `PART-${String(nextCodeNum).padStart(3, '0')}`;
    while (existingCodes.has(generatedCode)) {
      nextCodeNum += 1;
      generatedCode = `PART-${String(nextCodeNum).padStart(3, '0')}`;
    }
    setForm({
      code: generatedCode,
      name: '',
      category: 'Sparepart',
      unit: 'Pcs',
      stock: 10,
      minStock: 3,
      buyPrice: 50000,
      sellPrice: 100000
    });
    setShowAddEditModal(true);
  };

  const handleOpenEdit = (item: any) => {
    setEditingItem(item);
    setForm({
      code: item.code || '',
      name: item.name || '',
      category: item.category || 'Sparepart',
      unit: item.unit || 'Pcs',
      stock: Number(item.stock) || 0,
      minStock: Number(item.minStock) || 3,
      buyPrice: Number(item.buyPrice) || 0,
      sellPrice: Number(item.sellPrice) || 0
    });
    setShowAddEditModal(true);
  };

  const handleSaveItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.code.trim()) {
      showToast('Kode dan Nama suku cadang wajib diisi!', 'error');
      return;
    }

    const payload = {
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      category: form.category,
      unit: form.unit,
      stock: Math.max(0, Number(form.stock) || 0),
      minStock: Math.max(0, Number(form.minStock) || 0),
      buyPrice: Math.max(0, Number(form.buyPrice) || 0),
      sellPrice: Math.max(0, Number(form.sellPrice) || 0)
    };

    if (editingItem) {
      const updated = inventory.map((item: any) => {
        if (item.id === editingItem.id) {
          return {
            ...item,
            ...payload
          };
        }
        return item;
      });
      setInventory(updated);
      try {
      } catch (err) {}
      showToast(`Suku cadang "${payload.name}" berhasil diperbarui!`);
    } else {
      const duplicate = inventory.some((item: any) => item.code?.toUpperCase() === payload.code);
      const finalCode = duplicate ? `${payload.code}-${Date.now().toString().slice(-4)}` : payload.code;

      const newItem = {
        id: generateUniqueTimestampId(inventory, 'PART', 6),
        ...payload,
        code: finalCode
      };
      const updated = [newItem, ...inventory];
      setInventory(updated);
      try {
      } catch (err) {}
      showToast(`Suku cadang baru "${payload.name}" berhasil ditambahkan ke inventaris!`);
    }

    setShowAddEditModal(false);
  };

  const executeDeleteItem = () => {
    if (!itemToDelete) return;
    const targetId = itemToDelete.id;
    const targetName = itemToDelete.name;

    const updated = inventory.filter((item: any) => item.id !== targetId);
    setInventory(updated);
    try {
    } catch (err) {}

    showToast(`Suku cadang "${targetName}" berhasil dihapus dari inventaris.`, 'info');
    setItemToDelete(null);
  };

  return (
    <div className="space-y-6">
      {/* Header & Add Button */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <h2 className="text-xl font-bold text-slate-900">Inventaris Suku Cadang & Material</h2>
            <span className="bg-cyan-100 text-cyan-800 text-[10px] font-bold px-2.5 py-0.5 rounded-full">
              Terkoneksi ke Work Order
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola stok sparepart, freon, dan material AC. Penggunaan suku cadang pada Buat Work Order Baru otomatis memotong stok.
          </p>
        </div>
        <button
          onClick={handleOpenAdd}
          className="bg-cyan-600 hover:bg-cyan-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-md flex items-center space-x-2 cursor-pointer transition-all shrink-0"
        >
          <Plus className="w-4 h-4"/>
          <span>Tambah Suku Cadang Baru</span>
        </button>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div 
          onClick={() => setSelectedCategory('ALL')}
          className={`p-4 rounded-2xl border shadow-sm cursor-pointer transition-all ${
            selectedCategory === 'ALL' ? 'bg-cyan-50 border-cyan-500 ring-2 ring-cyan-500/20' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-[11px] font-bold text-slate-400 uppercase">Total Jenis Barang</p>
          <p className="text-2xl font-black text-slate-900 mt-1">{totalItems}</p>
          <p className="text-[10px] text-slate-500 mt-0.5 font-semibold">SKU Suku cadang terdaftar</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-cyan-600 uppercase">Total Unit Fisik Stok</p>
          <p className="text-2xl font-black text-cyan-700 mt-1">{totalPhysicalStock}</p>
          <p className="text-[10px] text-slate-500 mt-0.5 font-semibold">Kuantitas seluruh material</p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
          <p className="text-[11px] font-bold text-emerald-600 uppercase">Nilai Aset Modal</p>
          <p className="text-xl sm:text-2xl font-black text-emerald-700 mt-1 truncate" title={formatIDR(totalAssetValue)}>
            {formatIDR(totalAssetValue)}
          </p>
          <p className="text-[10px] text-slate-500 mt-0.5 font-semibold">Kalkulasi nilai beli stok</p>
        </div>

        <div 
          onClick={() => setSelectedCategory('CRITICAL')}
          className={`p-4 rounded-2xl border shadow-sm cursor-pointer transition-all ${
            selectedCategory === 'CRITICAL' ? 'bg-rose-50 border-rose-500 ring-2 ring-rose-500/20' : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex justify-between items-start">
            <p className="text-[11px] font-bold text-rose-500 uppercase">Stok Kritis / Menipis</p>
            {criticalItemsCount > 0 && <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping"></span>}
          </div>
          <p className="text-2xl font-black text-rose-600 mt-1">{criticalItemsCount}</p>
          <p className="text-[10px] text-rose-700 font-semibold mt-0.5">Stok di bawah batas minimum</p>
        </div>
      </div>

      {/* Filter Tabs & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
        <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 sm:pb-0">
          {categories.map(cat => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                selectedCategory === cat 
                  ? 'bg-slate-900 text-white shadow-sm' 
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat === 'ALL' ? 'Semua Kategori' : cat === 'AC Baru' ? 'Unit AC Baru' : cat === 'AC Second' ? 'Unit AC Second' : cat}
            </button>
          ))}
          <button
            onClick={() => setSelectedCategory('CRITICAL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
              selectedCategory === 'CRITICAL' 
                ? 'bg-rose-600 text-white shadow-sm' 
                : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
            }`}
          >
            Stok Kritis ({criticalItemsCount})
          </button>
        </div>

        <div className="relative min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Cari kode atau nama suku cadang..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 pl-9 pr-8 py-1.5 rounded-xl text-xs font-medium focus:outline-none focus:border-cyan-500"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 text-xs font-bold"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-400 uppercase font-semibold">
              <th className="pb-3">Kode</th>
              <th className="pb-3">Nama Suku Cadang</th>
              <th className="pb-3">Kategori</th>
              <th className="pb-3">Stok Tersedia</th>
              <th className="pb-3">Min. Stok</th>
              <th className="pb-3">Harga Beli</th>
              <th className="pb-3">Harga Jual</th>
              <th className="pb-3">Margin Laba</th>
              <th className="pb-3">Status</th>
              <th className="pb-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredInventory.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-8 text-center text-slate-400">
                  Tidak ada suku cadang yang sesuai dengan kriteria pencarian.
                </td>
              </tr>
            ) : (
              filteredInventory.map(item => {
                const isLow = item.stock <= item.minStock;
                const margin = (Number(item.sellPrice) || 0) - (Number(item.buyPrice) || 0);
                return (
                  <tr key={item.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 font-mono font-bold text-cyan-700">{item.code}</td>
                    <td className="py-3">
                      <span className="font-bold text-slate-900 block">{item.name}</span>
                      <span className="text-[10px] text-slate-400 font-mono">ID: {item.id}</span>
                    </td>
                    <td className="py-3">
                      <span className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                        item.category === 'AC Baru'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : item.category === 'AC Second'
                          ? 'bg-amber-50 text-amber-900 border-amber-300'
                          : item.category === 'Freon'
                          ? 'bg-cyan-50 text-cyan-800 border-cyan-200'
                          : item.category === 'Sparepart'
                          ? 'bg-blue-50 text-blue-800 border-blue-200'
                          : item.category === 'Elektrikal'
                          ? 'bg-purple-50 text-purple-800 border-purple-200'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}>
                        {item.category === 'AC Baru' ? 'Unit AC Baru' : item.category === 'AC Second' ? 'Unit AC Second' : item.category}
                      </span>
                    </td>
                    <td className="py-3">
                      <span className={`font-black text-sm ${isLow ? 'text-rose-600' : 'text-slate-900'}`}>
                        {item.stock}
                      </span>
                      <span className="text-slate-500 text-xs ml-1 font-medium">{item.unit}</span>
                    </td>
                    <td className="py-3 text-slate-500 font-medium">
                      {item.minStock} {item.unit}
                    </td>
                    <td className="py-3 text-slate-600 font-mono">{formatIDR(item.buyPrice)}</td>
                    <td className="py-3 font-bold text-slate-900 font-mono">{formatIDR(item.sellPrice)}</td>
                    <td className="py-3">
                      <span className={`font-semibold font-mono text-[11px] ${margin >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                        +{formatIDR(margin)}
                      </span>
                    </td>
                    <td className="py-3">
                      <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold inline-flex items-center space-x-1 ${
                        isLow ? 'bg-rose-100 text-rose-800 border border-rose-200' : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                      }`}>
                        {isLow ? (
                          <>
                            <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                            <span>Stok Menipis</span>
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                            <span>Aman</span>
                          </>
                        )}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <div className="flex items-center justify-end space-x-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          className="p-1.5 bg-slate-100 hover:bg-cyan-50 hover:text-cyan-700 text-slate-600 rounded-lg transition-all cursor-pointer"
                          title="Edit Suku Cadang"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setItemToDelete(item)}
                          className="p-1.5 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 rounded-lg transition-all cursor-pointer"
                          title="Hapus Suku Cadang"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Add & Edit Modal */}
      {showAddEditModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveItem} className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center shrink-0">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base">
                    {editingItem ? 'Edit Suku Cadang' : 'Tambah Suku Cadang Baru'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {editingItem ? `Perbarui data untuk kode ${editingItem.code}` : 'Masukkan data suku cadang atau material AC baru'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddEditModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Kode Barang *</label>
                  <input
                    type="text"
                    required
                    value={form.code}
                    onChange={e => setForm({...form, code: e.target.value.toUpperCase()})}
                    placeholder="e.g. PART-006, FREON-R32"
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono font-bold text-cyan-800 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Kategori *</label>
                  <select
                    value={form.category}
                    onChange={e => {
                      const newCat = e.target.value;
                      const isAcUnit = newCat === 'AC Baru' || newCat === 'AC Second';
                      setForm({
                        ...form,
                        category: newCat,
                        unit: isAcUnit && form.unit === 'Pcs' ? 'Unit' : form.unit
                      });
                    }}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500 cursor-pointer"
                  >
                    <option value="AC Baru">Unit AC Baru (Baru/Pabrik)</option>
                    <option value="AC Second">Unit AC Second (Bekas Berkualitas)</option>
                    <option value="Freon">Freon</option>
                    <option value="Sparepart">Sparepart</option>
                    <option value="Elektrikal">Elektrikal</option>
                    <option value="Material">Material</option>
                    <option value="Aksesoris">Aksesoris</option>
                    <option value="Peralatan">Peralatan</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Nama Suku Cadang / Material / Unit AC *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={e => setForm({...form, name: e.target.value})}
                  placeholder="e.g. Unit AC Daikin 1 PK (Baru), Panasonic 0.5 PK (Second), Freon R32, Kapasitor 35uF"
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Satuan</label>
                  <select
                    value={form.unit}
                    onChange={e => setForm({...form, unit: e.target.value})}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500 cursor-pointer"
                  >
                    <option value="Pcs">Pcs</option>
                    <option value="Tabung">Tabung</option>
                    <option value="Meter">Meter</option>
                    <option value="Roll">Roll</option>
                    <option value="Set">Set</option>
                    <option value="Unit">Unit</option>
                    <option value="Liter">Liter</option>
                    <option value="Botol">Botol</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Stok Saat Ini *</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.stock}
                    onChange={e => setForm({...form, stock: Number(e.target.value)})}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-bold focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Batas Min. Stok</label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.minStock}
                    onChange={e => setForm({...form, minStock: Number(e.target.value)})}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Harga Beli / Modal (IDR)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.buyPrice}
                    onChange={e => setForm({...form, buyPrice: Number(e.target.value)})}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500 font-mono"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Harga Jual Pelanggan (IDR)</label>
                  <input
                    type="number"
                    min="0"
                    value={form.sellPrice}
                    onChange={e => setForm({...form, sellPrice: Number(e.target.value)})}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-bold text-emerald-800 focus:outline-none focus:border-cyan-500 font-mono"
                  />
                </div>
              </div>

              {/* Profit Preview Box */}
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-500">Estimasi Margin Laba / Unit:</span>
                <span className="font-black text-emerald-700 text-sm">
                  {formatIDR((Number(form.sellPrice) || 0) - (Number(form.buyPrice) || 0))}
                </span>
              </div>
            </div>

            <div className="pt-2 flex justify-end space-x-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAddEditModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl font-bold text-xs shadow-md cursor-pointer transition-all"
              >
                {editingItem ? 'Simpan Perubahan' : 'Tambahkan Suku Cadang'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {itemToDelete && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-rose-200">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 border border-rose-200">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base">Hapus Suku Cadang</h3>
                  <p className="text-xs text-rose-600 font-semibold">Konfirmasi Penghapusan Barang</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <XCircle className="w-6 h-6"/>
              </button>
            </div>

            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Kode:</span>
                <span className="font-mono font-bold text-cyan-700">{itemToDelete.code}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Nama Barang:</span>
                <span className="font-bold text-slate-900">{itemToDelete.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Stok Saat Ini:</span>
                <span className="font-bold text-slate-900">{itemToDelete.stock} {itemToDelete.unit}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Harga Jual:</span>
                <span className="font-bold text-slate-900">{formatIDR(itemToDelete.sellPrice)}</span>
              </div>
            </div>

            <p className="text-xs text-rose-700 font-medium bg-rose-50 p-3 rounded-xl border border-rose-200">
              Apakah Anda yakin ingin menghapus barang ini? Data inventaris ini akan dihapus secara permanen.
            </p>

            <div className="pt-2 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setItemToDelete(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={executeDeleteItem}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-xs shadow-md cursor-pointer transition-all flex items-center space-x-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Ya, Hapus Barang</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 13. INVOICE FISIK A5 LANDSCAPE & INVOICES VIEW
// ==========================================

// Helper fungsi terbilang angka rupiah dalam Bahasa Indonesia
function terbilangRupiah(nominal: number): string {
  if (!nominal || isNaN(nominal) || nominal <= 0) return 'Nol Rupiah';
  const angka = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];
  const konversi = (n: number): string => {
    if (n < 12) return angka[n];
    if (n < 20) return konversi(n - 10) + ' Belas';
    if (n < 100) return konversi(Math.floor(n / 10)) + ' Puluh ' + konversi(n % 10);
    if (n < 200) return 'Seratus ' + konversi(n - 100);
    if (n < 1000) return konversi(Math.floor(n / 100)) + ' Ratus ' + konversi(n % 100);
    if (n < 2000) return 'Seribu ' + konversi(n - 1000);
    if (n < 1000000) return konversi(Math.floor(n / 1000)) + ' Ribu ' + konversi(n % 1000);
    if (n < 1000000000) return konversi(Math.floor(n / 1000000)) + ' Juta ' + konversi(n % 1000000);
    if (n < 1000000000000) return konversi(Math.floor(n / 1000000000)) + ' Milyar ' + konversi(n % 1000000000);
    return '';
  };
  return (konversi(Math.floor(nominal)).trim().replace(/\s+/g, ' ') + ' Rupiah');
}

// Komponen Dokumen Invoice Fisik Standar Kertas A5 Landscape (210mm × 148mm)
const InvoiceDocumentA5Landscape = React.forwardRef<HTMLDivElement, {
  invoice: any;
  customer: any;
  workOrder: any;
  unit: any;
  companySettings: any;
  formatIDR: (val: number) => string;
  isPdfCapturing?: boolean;
  units?: any[];
  customers?: any[];
  workOrders?: any[];
  technicians?: any[];
}>(({ invoice, customer, workOrder, unit, companySettings, formatIDR, isPdfCapturing, units, customers, workOrders, technicians }, ref) => {
  if (!invoice) return null;

  const effectiveWo = workOrder || workOrders?.find((w: any) => w.id === invoice?.woId);
  const effectiveCust = customer || customers?.find((c: any) => c.id === (invoice?.customerId || effectiveWo?.customerId));
  const effectiveUnit = unit 
    || (units?.find((u: any) => u.id === effectiveWo?.unitId))
    || (units?.find((u: any) => u.customerId === (effectiveCust?.id || invoice?.customerId || effectiveWo?.customerId)))
    || null;
  const assignedTechnician = technicians?.find((tech: any) => tech.id === effectiveWo?.technicianId);
  const assignedHelper = technicians?.find((tech: any) => tech.id === effectiveWo?.helperId);

  const jobTypesStr = effectiveWo?.jobTypes?.length 
    ? effectiveWo.jobTypes.join(', ') 
    : (effectiveWo?.jobType || 'Jasa Servis & Perawatan AC');

  // Siapkan itemized rincian tagihan
  const items = [];
  // 1. Jasa Servis (Multi-unit itemized or single unit)
  if (effectiveWo?.units && effectiveWo.units.length > 1) {
    effectiveWo.units.forEach((uItem: any, idx: number) => {
      const uObj = units?.find((u: any) => u.id === uItem.unitId) || null;
      const unitLabel = uObj ? `${uObj.brand} ${uObj.model ? `(${uObj.model})` : ''} - ${uObj.location || 'Ruangan'}` : `Unit ${idx + 1}`;
      const srvNames = uItem.serviceNames && uItem.serviceNames.length > 0
        ? uItem.serviceNames.join(', ')
        : (effectiveWo.jobTypes?.join(', ') || effectiveWo.jobType || 'Jasa Servis AC');
      items.push({
        no: items.length + 1,
        name: `Jasa Unit ${idx + 1}: ${unitLabel}`,
        detail: `Layanan: ${srvNames}${uItem.notes ? ` • Ket: ${uItem.notes}` : ''}`,
        qty: 1,
        unit: 'Unit',
        price: uItem.serviceFee || 0,
        discount: 0,
        total: uItem.serviceFee || 0
      });
    });
  } else {
    items.push({
      no: 1,
      name: `Jasa Pekerjaan: ${jobTypesStr}`,
      detail: effectiveWo?.complaint ? `Keluhan: "${effectiveWo.complaint.substring(0, 45)}..."` : 'Sesuai SOP Coolpro AC',
      qty: 1,
      unit: 'Paket',
      price: invoice.subtotal || 0,
      discount: invoice.discount || 0,
      total: (invoice.subtotal || 0) - (invoice.discount || 0)
    });
  }

  // 2. Sparepart & Material (jika ada)
  if (effectiveWo?.partsUsed && effectiveWo.partsUsed.length > 0) {
    effectiveWo.partsUsed.forEach((part: any, idx: number) => {
      const partPrice = part.sellPrice || part.price || 0;
      const partQty = part.qty || 1;
      items.push({
        no: items.length + 1,
        name: `Sparepart: ${part.name || part.item || 'Suku Cadang'}`,
        detail: part.code ? `Kode: ${part.code}` : 'Material penggantian resmi',
        qty: partQty,
        unit: part.unit || 'Pcs',
        price: partPrice,
        discount: 0,
        total: partQty * partPrice
      });
    });
  } else if (invoice.partsFee && invoice.partsFee > 0) {
    items.push({
      no: items.length + 1,
      name: 'Material & Suku Cadang Tambahan',
      detail: 'Penggantian suku cadang & bahan pendingin',
      qty: 1,
      unit: 'Paket',
      price: invoice.partsFee,
      discount: 0,
      total: invoice.partsFee
    });
  }

  const isPaid = invoice.status === 'Lunas';
  const isPending = invoice.status === 'Pending';

  return (
    <div
      ref={ref}
      id={`invoice-a5-sheet-${invoice.id}`}
      className="invoice-a5-landscape-sheet bg-white text-slate-900 border border-slate-300 shadow-lg mx-auto print:shadow-none print:border-none select-text"
      style={{
        width: '100%',
        maxWidth: '210mm',
        minHeight: '146mm',
        boxSizing: 'border-box',
        padding: '6mm 8mm 5mm 8mm',
        fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        position: 'relative',
        backgroundColor: '#ffffff'
      }}
    >
      {/* 1. KOP SURAT PERUSAHAAN & HEADER INVOICE */}
      <div className="border-b-2 border-slate-800 pb-2">
        <div className="flex justify-between items-start gap-3">
          {/* Sisi Kiri: Identitas Perusahaan Coolpro AC */}
          <div className="flex items-center space-x-3">
            {companySettings?.logoUrl ? (
              <div className="w-12 h-12 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
                <img
                  src={companySettings.logoUrl}
                  alt={companySettings.name || 'Logo'}
                  className="max-h-full max-w-full object-contain"
                />
              </div>
            ) : (
              <div className="w-12 h-12 rounded-lg bg-cyan-700 text-white flex items-center justify-center shrink-0 font-black text-sm">
                AC
              </div>
            )}
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="text-sm font-black tracking-tight text-slate-900 uppercase">
                  {companySettings?.name || 'COOLPRO AC JAKARTA'}
                </h1>
                <span className="text-[9px] font-bold bg-cyan-100 text-cyan-800 px-1.5 py-0.2 rounded border border-cyan-200 uppercase print:border-slate-300">
                  Resmi
                </span>
              </div>
              <p className="text-[8.5px] font-bold text-cyan-800 uppercase tracking-wider">
                {companySettings?.tagline || 'Spesialis Servis, Perawatan, Bongkar Pasang & Perbaikan AC'}
              </p>
              <p className="text-[8px] text-slate-600 leading-tight">
                {companySettings?.address || 'Jl. Rasuna Said Kav. 8-9, Setiabudi'}, {companySettings?.city || 'Jakarta Selatan 12950'}
              </p>
              <div className="flex items-center space-x-3 text-[8px] text-slate-600 mt-0.5">
                <span><b>Telp:</b> {companySettings?.phone || '021-55512345'}</span>
                <span>•</span>
                <span><b>WhatsApp:</b> {companySettings?.whatsapp || '081199887766'}</span>
                <span>•</span>
                <span><b>Email:</b> {companySettings?.email || 'admin@coolproacjakarta.com'}</span>
              </div>
            </div>
          </div>

          {/* Sisi Kanan: Judul Invoice & Stempel Pembayaran */}
          <div className="text-right shrink-0 flex flex-col items-end">
            <h2 className="text-sm font-black tracking-widest uppercase text-slate-900 border-b border-slate-700 pb-0.5">
              FAKTUR / INVOICE FISIK
            </h2>
            <p className="text-[8px] font-mono text-slate-500 mt-0.5">
              Standar Kertas A5 Landscape (210×148mm)
            </p>
            {/* Stempel Cap Status */}
            <div className="mt-1">
              {isPaid ? (
                <div className="inline-block border-2 border-emerald-600 bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded font-black text-[10px] tracking-widest uppercase transform -rotate-2 shadow-xs">
                  ✔ LUNAS / PAID
                </div>
              ) : isPending ? (
                <div className="inline-block border-2 border-amber-600 bg-amber-50 text-amber-800 px-2 py-0.5 rounded font-black text-[10px] tracking-widest uppercase transform -rotate-2 shadow-xs">
                  ⏳ PENDING
                </div>
              ) : (
                <div className="inline-block border-2 border-rose-600 bg-rose-50 text-rose-800 px-2 py-0.5 rounded font-black text-[10px] tracking-widest uppercase transform -rotate-2 shadow-xs">
                  ✖ BELUM LUNAS
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. METADATA INVOICE, PELANGGAN & SPESIFIKASI UNIT AC (3 Kolom Kompak) */}
      <div className="grid grid-cols-3 gap-2 border border-slate-300 rounded p-2 bg-slate-50/70 text-[9px] my-1.5 print:bg-white">
        {/* Kolom 1: Informasi Invoice */}
        <div className="space-y-0.5 border-r border-slate-200 pr-2">
          <p className="font-bold text-[8.5px] uppercase tracking-wider text-cyan-900 border-b border-slate-200 pb-0.5">
            1. INFORMASI TAGIHAN
          </p>
          <div className="grid grid-cols-5 gap-0.5 pt-0.5">
            <span className="col-span-2 text-slate-500">No. Invoice</span>
            <span className="col-span-3 font-mono font-bold text-cyan-800">: {invoice.id}</span>
            <span className="col-span-2 text-slate-500">Ref. No. SPK</span>
            <span className="col-span-3 font-mono font-semibold text-slate-800">: {invoice.woId}</span>
            <span className="col-span-2 text-slate-500">Tgl. Terbit</span>
            <span className="col-span-3 text-slate-800">: {invoice.date}</span>
            <span className="col-span-2 text-slate-500">Jatuh Tempo</span>
            <span className="col-span-3 text-slate-800">: {invoice.dueDate}</span>
            <span className="col-span-2 text-slate-500">Metode Bayar</span>
            <span className="col-span-3 font-semibold text-slate-900">: {invoice.paymentMethod || 'Transfer BCA'}</span>
          </div>
        </div>

        {/* Kolom 2: Ditagihkan Kepada (Customer) */}
        <div className="space-y-0.5 border-r border-slate-200 pr-2">
          <p className="font-bold text-[8.5px] uppercase tracking-wider text-cyan-900 border-b border-slate-200 pb-0.5">
            2. DITAGIHKAN KEPADA (PELANGGAN)
          </p>
          <div className="grid grid-cols-5 gap-0.5 pt-0.5">
            <span className="col-span-2 text-slate-500">Nama Klien</span>
            <span className="col-span-3 font-bold text-slate-900">: {effectiveCust?.name || '-'}</span>
            <span className="col-span-2 text-slate-500">No. Telp / WA</span>
            <span className="col-span-3 text-slate-800">: {effectiveCust?.phone || effectiveCust?.whatsapp || '-'}</span>
            <span className="col-span-2 text-slate-500">Alamat</span>
            <span className="col-span-3 text-slate-800 truncate" title={effectiveCust?.address}>: {effectiveCust?.address || '-'}</span>
            <span className="col-span-2 text-slate-500">Wilayah</span>
            <span className="col-span-3 text-slate-800">: {effectiveCust?.district ? effectiveCust.district + ', ' : ''}{effectiveCust?.city || 'Jakarta'}</span>
          </div>
        </div>

        {/* Kolom 3: Identitas Unit AC */}
        <div className="space-y-0.5">
          <p className="font-bold text-[8.5px] uppercase tracking-wider text-cyan-900 border-b border-slate-200 pb-0.5">
            3. SPESIFIKASI UNIT AC {effectiveWo?.units && effectiveWo.units.length > 1 ? `(${effectiveWo.units.length} UNIT)` : ''}
          </p>
          {effectiveWo?.units && effectiveWo.units.length > 1 ? (
            <div className="pt-0.5 space-y-0.5">
              {effectiveWo.units.slice(0, 3).map((uItem: any, idx: number) => {
                const uObj = units?.find((u: any) => u.id === uItem.unitId);
                return (
                  <div key={idx} className="text-[8px] leading-tight text-slate-800 flex justify-between items-center">
                    <span className="font-bold text-slate-900 truncate">
                      {idx + 1}. {uObj ? uObj.brand : 'AC'} ({uObj?.pk || '1 PK'} - {uObj?.location || 'Ruang'})
                    </span>
                  </div>
                );
              })}
              {effectiveWo.units.length > 3 && (
                <div className="text-[7.5px] text-cyan-800 font-bold">+ {effectiveWo.units.length - 3} unit lainnya</div>
              )}
              <div className="text-[8px] pt-0.5 font-bold text-emerald-700">
                Garansi Servis: {(effectiveWo?.warrantyDays !== undefined && effectiveWo?.warrantyDays !== null && !Number.isNaN(Number(effectiveWo.warrantyDays))) ? Number(effectiveWo.warrantyDays) : 14} Hari Kerja
              </div>
              <div className="grid grid-cols-2 gap-x-1 text-[7.5px] leading-tight text-slate-700">
                <span className="truncate"><b>Teknisi:</b> {assignedTechnician?.name || '-'}</span>
                <span className="truncate"><b>Helper:</b> {assignedHelper?.name || '-'}</span>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-5 gap-0.5 pt-0.5">
              <span className="col-span-2 text-slate-500">Merek / Seri</span>
              <span className="col-span-3 font-bold text-slate-900">: {effectiveUnit ? `${effectiveUnit.brand || '-'} ${effectiveUnit.model ? `(${effectiveUnit.model})` : ''}` : '-'}</span>
              <span className="col-span-2 text-slate-500">Kapasitas / Tipe</span>
              <span className="col-span-3 text-slate-800">: {effectiveUnit ? `${effectiveUnit.pk || '-'} (${effectiveUnit.type || 'Split Wall'})` : '-'}</span>
              <span className="col-span-2 text-slate-500">Lokasi Unit</span>
              <span className="col-span-3 font-medium text-slate-900">: {effectiveUnit?.location || 'Ruangan Pelanggan'}</span>
              <span className="col-span-2 text-slate-500">Garansi Servis</span>
              <span className="col-span-3 font-bold text-emerald-700">: {(effectiveWo?.warrantyDays !== undefined && effectiveWo?.warrantyDays !== null && !Number.isNaN(Number(effectiveWo.warrantyDays))) ? Number(effectiveWo.warrantyDays) : 14} Hari Kerja</span>
              <span className="col-span-2 text-slate-500">Teknisi</span>
              <span className="col-span-3 truncate font-semibold text-slate-800">: {assignedTechnician?.name || '-'}</span>
              <span className="col-span-2 text-slate-500">Helper</span>
              <span className="col-span-3 truncate font-semibold text-slate-800">: {assignedHelper?.name || '-'}</span>
            </div>
          )}
        </div>
      </div>

      {/* 3. TABEL ITEM RINCIAN JASA PEKERJAAN & SUKU CADANG */}
      <div className="border border-slate-300 rounded overflow-hidden mb-1">
        <table className="w-full text-left text-[8.5px] border-collapse">
          <thead>
            <tr className="bg-slate-800 text-white uppercase font-bold text-[8px] tracking-wider">
              <th className="py-1 px-1.5 text-center w-6 border-r border-slate-700">No</th>
              <th className="py-1 px-2 border-r border-slate-700">Deskripsi Layanan & Suku Cadang</th>
              <th className="py-1 px-1.5 text-center w-14 border-r border-slate-700">Qty / Satuan</th>
              <th className="py-1 px-2 text-right w-24 border-r border-slate-700">Harga Satuan</th>
              <th className="py-1 px-2 text-right w-20 border-r border-slate-700">Potongan</th>
              <th className="py-1 px-2 text-right w-24">Jumlah (IDR)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 bg-white">
            {items.map((it) => (
              <tr key={it.no} className="hover:bg-slate-50">
                <td className="py-1 px-1.5 text-center font-bold text-slate-600 border-r border-slate-200">{it.no}</td>
                <td className="py-1 px-2 border-r border-slate-200">
                  <span className="font-bold text-slate-900 block">{it.name}</span>
                  <span className="text-[7.5px] text-slate-500 block">{it.detail}</span>
                </td>
                <td className="py-1 px-1.5 text-center font-medium text-slate-800 border-r border-slate-200">
                  {it.qty} {it.unit}
                </td>
                <td className="py-1 px-2 text-right font-medium text-slate-800 border-r border-slate-200">
                  {formatIDR(it.price)}
                </td>
                <td className="py-1 px-2 text-right text-slate-600 border-r border-slate-200">
                  {it.discount > 0 ? formatIDR(it.discount) : '-'}
                </td>
                <td className="py-1 px-2 text-right font-bold text-slate-900">
                  {formatIDR(it.total)}
                </td>
              </tr>
            ))}
            {/* Baris kosong pelengkap agar proporsi A5 tetap konsisten */}
            {items.length === 1 && (
              <tr className="text-slate-300 italic text-[7.5px]">
                <td className="py-1 px-1.5 text-center border-r border-slate-200">-</td>
                <td className="py-1 px-2 border-r border-slate-200 text-slate-400">Garansi Layanan Resmi Coolpro AC Jakarta (14 Hari)</td>
                <td className="py-1 px-1.5 text-center border-r border-slate-200">1 Dokumen</td>
                <td className="py-1 px-2 text-right border-r border-slate-200">Termasuk</td>
                <td className="py-1 px-2 text-right border-r border-slate-200">-</td>
                <td className="py-1 px-2 text-right font-medium text-slate-500">Rp 0</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* 4. TOTAL & TERBILANG & REKENING PEMBAYARAN */}
      <div className="grid grid-cols-12 gap-2 text-[8.5px] pt-0.5">
        {/* Sisi Kiri: Rekening Bank, Terbilang & Catatan Garansi (7 Kolom) */}
        <div className="col-span-7 space-y-1">
          {/* Terbilang */}
          <div className="bg-slate-50 border border-slate-200 rounded p-1">
            <span className="text-[7.5px] text-slate-500 font-bold uppercase block">Terbilang:</span>
            <p className="font-semibold italic text-slate-900 text-[8.5px]">
              # {terbilangRupiah(invoice.total)} #
            </p>
          </div>

          {/* Rekening Pembayaran Resmi Perusahaan */}
          {(() => {
            const accounts = (companySettings?.bankAccounts && companySettings.bankAccounts.length > 0)
              ? companySettings.bankAccounts
              : [
                  { id: 'BANK-01', bankName: 'BCA', accountNumber: '5410-8899-23', accountHolder: 'PT Coolpro Solusi Servisindo', isPrimary: true },
                  { id: 'BANK-02', bankName: 'Mandiri', accountNumber: '137-00-9876543-2', accountHolder: 'PT Coolpro Solusi Servisindo', isPrimary: false }
                ];

            const bankSummaryNames = accounts.map((a: any) => a.bankName).join(' / ');

            return (
              <div className="border border-slate-200 rounded p-1 bg-white space-y-0.5">
                <div className="flex justify-between items-center text-[7.5px] text-slate-500 font-bold uppercase border-b border-slate-100 pb-0.5">
                  <span className="flex items-center space-x-1">
                    <span>Rekening Pembayaran Transfer Resmi ({accounts.length} Bank):</span>
                  </span>
                  <span className="text-cyan-800 font-mono text-[7px] truncate max-w-[130px] text-right" title={bankSummaryNames}>
                    {bankSummaryNames}
                  </span>
                </div>
                <div className={`grid ${accounts.length > 2 ? 'grid-cols-3' : 'grid-cols-2'} gap-1 text-[8px]`}>
                  {accounts.map((acc: any, i: number) => (
                    <div key={acc.id || i} className="truncate bg-slate-50/50 p-0.5 rounded border border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-600 font-bold">Bank {acc.bankName}</span>
                        {acc.isPrimary && <span className="text-[6.5px] bg-emerald-100 text-emerald-800 font-bold px-1 rounded">Utama</span>}
                      </div>
                      <b className="font-mono text-slate-900 block tracking-tight text-[8px]">{acc.accountNumber}</b>
                      <span className="block text-[6.5px] text-slate-500 truncate" title={`a.n ${acc.accountHolder}`}>
                        a.n {acc.accountHolder}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Ketentuan Garansi & Fisik */}
          <div className="text-[7.5px] text-slate-500 leading-tight">
            <p>• <b>Ketentuan:</b> Pembayaran via transfer dianggap sah setelah dana diterima di rekening resmi.</p>
            <p>• <b>Garansi 14 Hari:</b> Berlaku untuk pekerjaan yang sama dengan menyertakan fisik Invoice & SPK ini.</p>
          </div>
        </div>

        {/* Sisi Kanan: Ringkasan Total Tagihan (5 Kolom) */}
        <div className="col-span-5 bg-slate-50/80 border border-slate-200 rounded p-1.5 flex flex-col justify-between">
          <div className="space-y-1">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal Jasa Servis:</span>
              <span className="font-semibold">{formatIDR(invoice.subtotal || 0)}</span>
            </div>
            {invoice.partsFee > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>Subtotal Suku Cadang:</span>
                <span className="font-semibold">{formatIDR(invoice.partsFee)}</span>
              </div>
            )}
            {invoice.discount > 0 && (
              <div className="space-y-0.5 border-t border-dashed border-rose-200 pt-0.5">
                {effectiveWo?.discountsApplied && effectiveWo.discountsApplied.length > 1 ? (
                  <>
                    <div className="flex justify-between text-rose-700 font-bold text-[7.5px] uppercase">
                      <span>Potongan Diskon ({effectiveWo.discountsApplied.length} Kupon):</span>
                      <span>-{formatIDR(invoice.discount)}</span>
                    </div>
                    {effectiveWo.discountsApplied.map((d: any, dIdx: number) => (
                      <div key={dIdx} className="flex justify-between text-rose-600 pl-1 text-[7px]">
                        <span className="truncate max-w-[120px]">• [{d.code}] {d.name}:</span>
                        <span className="font-semibold shrink-0">-{formatIDR(d.amount)}</span>
                      </div>
                    ))}
                  </>
                ) : (
                  <div className="flex justify-between text-rose-600 font-medium">
                    <span>Potongan / Diskon{effectiveWo?.discountCode ? ` (${effectiveWo.discountCode})` : ''}:</span>
                    <span>-{formatIDR(invoice.discount)}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="pt-1 mt-1 border-t-2 border-slate-800 flex justify-between items-center bg-cyan-50/80 -mx-1.5 -mb-1.5 p-1.5 rounded-b">
            <div>
              <span className="text-[7.5px] font-black uppercase tracking-wider text-cyan-900 block">TOTAL TAGIHAN</span>
              <span className="text-[7px] text-slate-500">{isPaid ? 'Status: LUNAS' : 'Status: Menunggu Pembayaran'}</span>
            </div>
            <div className="text-right">
              <span className="text-sm font-black text-slate-900 tracking-tight">
                {formatIDR(invoice.total || 0)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 5. TANDA TANGAN FISIK (2 KOLOM: CUSTOMER & COOLPRO AC) */}
      <div className="grid grid-cols-2 gap-6 pt-2 border-t border-slate-300 text-[8.5px] mt-1.5">
        {/* Kolom Tanda Tangan Customer */}
        <div className="text-center">
          <p className="font-semibold text-slate-600">Diterima & Disetujui Oleh Pelanggan,</p>
          <div className="h-9 flex items-center justify-center">
            {/* Area tanda tangan fisik */}
            <span className="text-[7.5px] text-slate-300 italic">( Tanda Tangan Customer )</span>
          </div>
          <p className="font-bold text-slate-900 border-t border-dotted border-slate-400 pt-0.5 inline-block min-w-[120px]">
            {customer?.name || '( ............................................... )'}
          </p>
          <p className="text-[7.5px] text-slate-500">Customer / Perwakilan</p>
        </div>

        {/* Kolom Tanda Tangan Perusahaan */}
        <div className="text-center">
          <p className="font-semibold text-slate-600">Hormat Kami, {companySettings?.name || 'Coolpro AC Jakarta'}</p>
          <div className="h-9 relative flex items-center justify-center">
            {/* Stempel Cap Digital */}
            <div className="border border-cyan-800 text-cyan-800 rounded px-2 py-0.5 text-[7px] font-black tracking-widest uppercase transform rotate-2 opacity-80">
              COOLPRO AC JAKARTA • FINANCE
            </div>
          </div>
          <p className="font-bold text-slate-900 border-t border-dotted border-slate-400 pt-0.5 inline-block min-w-[120px]">
            ( Bagian Administrasi / Kasir )
          </p>
          <p className="text-[7.5px] text-slate-500">Coolpro AC Jakarta Official</p>
        </div>
      </div>
    </div>
  );
});

// ==========================================
// 13. INVOICES VIEW (With Admin Physical Invoice A5 Landscape, Print & PDF Download)
// ==========================================
function InvoicesView({ invoices, setInvoices, customers, workOrders, units, technicians, whatsappTemplates, formatIDR, showToast, companySettings, handleRefreshData = null, isRefreshing = false }: any) {
  const [viewTab, setViewTab] = useState<'list' | 'preview_a5'>('list');
  const [showWaModal, setShowWaModal] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState(invoices[0] || null);
  const liveActiveInvoice = useMemo(
    () => (activeInvoice ? (invoices.find((i: any) => i.id === activeInvoice.id) || activeInvoice) : null),
    [invoices, activeInvoice]
  );
  const invoiceWaTemplates = useMemo(() => {
    const hasPaidTemplate = whatsappTemplates.some((template: any) =>
      template.id === PAID_INVOICE_WA_TEMPLATE.id || template.title === PAID_INVOICE_WA_TEMPLATE.title
    );
    return hasPaidTemplate ? whatsappTemplates : [...whatsappTemplates, PAID_INVOICE_WA_TEMPLATE];
  }, [whatsappTemplates]);
  const findDefaultInvoiceTemplateId = () => {
    const found = invoiceWaTemplates.find((t: any) => t.id === 'TMP-04')
      || invoiceWaTemplates.find((t: any) => String(t.title || '').toLowerCase().includes('invoice'))
      || invoiceWaTemplates[3]
      || invoiceWaTemplates[0];
    return found?.id || '';
  };

  const [selectedTemplateId, setSelectedTemplateId] = useState(() => findDefaultInvoiceTemplateId());
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [isDownloadingInvPdf, setIsDownloadingInvPdf] = useState(false);
  const [autoDownloadInvoiceBeforeWa, setAutoDownloadInvoiceBeforeWa] = useState(true);

  const invoiceSheetRef = useRef<HTMLDivElement>(null);
  const modalInvoiceRef = useRef<HTMLDivElement>(null);
  const invoiceWaPreviewRef = useRef<HTMLDivElement>(null);

  const getInvoiceWaTemplate = (templateId: string) =>
    invoiceWaTemplates.find((template: any) => template.id === templateId) || PAID_INVOICE_WA_TEMPLATE;

  const openInvoiceWaModal = (inv: any) => {
    setActiveInvoice(inv);
    const paidTemplate = invoiceWaTemplates.find((template: any) =>
      template.id === PAID_INVOICE_WA_TEMPLATE.id || template.title === PAID_INVOICE_WA_TEMPLATE.title
    );
    setSelectedTemplateId(inv.status === 'Lunas' && paidTemplate ? paidTemplate.id : findDefaultInvoiceTemplateId());
    setAutoDownloadInvoiceBeforeWa(true);
    setShowWaModal(true);
  };

  const handleOpenA5Modal = (inv: any) => {
    setActiveInvoice(inv);
    setShowDetailModal(true);
  };

  const [showPrinterGuide, setShowPrinterGuide] = useState(false);
  const [printPaperSize, setPrintPaperSize] = useState<'A5' | 'A4'>('A5');

  const handlePrintInvoice = (invToPrint?: any, paperSize?: 'A5' | 'A4') => {
    const inv = invToPrint || activeInvoice;
    const chosenSize = paperSize || printPaperSize || 'A5';
    if (!inv) {
      showToast('Pilih invoice terlebih dahulu!', 'error');
      return;
    }

    const printOptions: PrintDocOptions = {
      title: `Invoice-${inv.id}-${inv.customerId || 'Customer'}`,
      paperSize: chosenSize,
      orientation: chosenSize === 'A5' ? 'landscape' : 'portrait',
      bodyClass: chosenSize === 'A5' ? 'printing-invoice-a5' : 'printing-spk-a4'
    };

    showToast(`Membuka dialog cetak printer fisik untuk Invoice ${inv.id} (${chosenSize} ${chosenSize === 'A5' ? 'Lanskap' : 'Potret'})...`, 'info');

    // If printing the invoice currently visible in modal/preview, print directly from that DOM node
    const isActiveVisible = activeInvoice && activeInvoice.id === inv.id;
    const visibleTargetEl = isActiveVisible
      ? ((showDetailModal && modalInvoiceRef.current) || invoiceSheetRef.current || document.getElementById(`invoice-a5-sheet-${inv.id}`))
      : null;

    if (visibleTargetEl) {
      printPhysicalDocument(visibleTargetEl as HTMLElement, printOptions);
      return;
    }

    // Otherwise render ONLY this single invoice synchronously on-demand for instant 1-click printing
    const invWo = workOrders.find((w: any) => w.id === inv.woId);
    const invCust = customers.find((c: any) => c.id === inv.customerId);
    const invUnit = units.find((u: any) => u.id === invWo?.unitId) || units.find((u: any) => u.customerId === inv.customerId);

    printReactDocument(
      <InvoiceDocumentA5Landscape
        invoice={inv}
        customer={invCust}
        workOrder={invWo}
        unit={invUnit}
        companySettings={companySettings}
        formatIDR={formatIDR}
        units={units}
        customers={customers}
        workOrders={workOrders}
        technicians={technicians}
      />,
      printOptions
    );
  };

  // Fungsi Download PDF format A5 Landscape
  const handleDownloadInvoicePdf = async (invToDownload?: any, forWhatsApp = false): Promise<boolean> => {
    const inv = invToDownload || activeInvoice;
    if (!inv) {
      showToast('Pilih invoice terlebih dahulu!', 'error');
      return false;
    }

    setIsDownloadingInvPdf(true);
    showToast(`Sedang membuat file PDF Invoice Fisik A5 Landscape (${inv.id})...`);

    let temporaryHost: HTMLDivElement | null = null;
    let temporaryRoot: ReturnType<typeof createRoot> | null = null;
    try {
      let targetEl: HTMLElement | null;
      if (forWhatsApp) {
        const invoiceWo = workOrders.find((wo: any) => wo.id === inv.woId);
        const invoiceCustomer = customers.find((customer: any) => customer.id === inv.customerId);
        const invoiceUnit = units.find((unit: any) => unit.id === invoiceWo?.unitId) || units.find((unit: any) => unit.customerId === inv.customerId);
        temporaryHost = document.createElement('div');
        temporaryHost.style.position = 'fixed';
        temporaryHost.style.left = '-10000px';
        temporaryHost.style.top = '0';
        temporaryHost.style.width = '210mm';
        temporaryHost.style.backgroundColor = '#ffffff';
        document.body.appendChild(temporaryHost);
        temporaryRoot = createRoot(temporaryHost);
        flushSync(() => temporaryRoot!.render(
          <InvoiceDocumentA5Landscape
            invoice={inv}
            customer={invoiceCustomer}
            workOrder={invoiceWo}
            unit={invoiceUnit}
            companySettings={companySettings}
            formatIDR={formatIDR}
            units={units}
            customers={customers}
            workOrders={workOrders}
            technicians={technicians}
          />
        ));
        targetEl = temporaryHost.querySelector('.invoice-a5-landscape-sheet');
      } else {
        // Prioritaskan modal jika terbuka, lalu sheet tab preview di layar, atau selector class
        targetEl = (showDetailModal && modalInvoiceRef.current)
          ? modalInvoiceRef.current
          : (invoiceSheetRef.current || document.getElementById(`invoice-a5-sheet-${inv.id}`) || document.querySelector('.invoice-a5-landscape-sheet')) as HTMLElement | null;
      }

      if (!targetEl) throw new Error('Visual dokumen Invoice tidak ditemukan');

      // Jeda sejenak untuk rendering fonts & image
      await new Promise(r => setTimeout(r, 160));

      const imgData = await toPng(targetEl as HTMLElement, {
        pixelRatio: 2, // Skala 2x agar teks tajam standar cetak
        backgroundColor: '#ffffff',
        cacheBust: true,
      });

      const img = new Image();
      img.src = imgData;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Gagal memproses visual dokumen Invoice'));
      });

      // Format A5 Landscape: 210mm lebar x 148mm tinggi
      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a5'
      });

      const pdfWidth = pdf.internal.pageSize.getWidth(); // 210mm
      const pdfHeight = pdf.internal.pageSize.getHeight(); // 148mm

      const imgWidth = pdfWidth;
      const imgHeight = (img.naturalHeight * pdfWidth) / img.naturalWidth;
      const topMargin = Math.max(0, (pdfHeight - imgHeight) / 2);

      pdf.addImage(imgData, 'PNG', 0, topMargin > 8 ? 5 : topMargin, imgWidth, imgHeight, undefined, 'FAST');

      const cust = customers.find(c => c.id === inv.customerId);
      const safeCustName = (cust?.name || 'Customer').replace(/[^a-zA-Z0-9]/g, '_');
      const filename = forWhatsApp
        ? `Invoice-${inv.id || inv.woId}-${safeCustName}.pdf`
        : `Invoice-A5-${inv.id}-${safeCustName}.pdf`;
      pdf.save(filename);

      showToast(`Invoice Fisik A5 Landscape berhasil disimpan: ${filename}`);
      return true;
    } catch (err) {
      console.error('Error saat membuat PDF Invoice:', err);
      if (forWhatsApp) {
        showToast('PDF Invoice gagal diunduh otomatis. WhatsApp tetap dibuka.', 'error');
      } else {
        showToast('Gagal render otomatis, membuka dialog cetak/simpan PDF...', 'error');
        handlePrintInvoice();
      }
      return false;
    } finally {
      temporaryRoot?.unmount();
      temporaryHost?.remove();
      setIsDownloadingInvPdf(false);
    }
  };

  const handleChangeStatus = (invId: string, newStatus: string) => {
    const updated = invoices.map(inv => inv.id === invId ? { ...inv, status: newStatus } : inv);
    setInvoices(updated);
    try {
    } catch (e) {}
    if (activeInvoice?.id === invId) {
      setActiveInvoice({ ...activeInvoice, status: newStatus });
    }
    showToast(`Status invoice berhasil diubah ke: ${newStatus}`);
  };

  const handleChangePaymentMethod = (invId: string, newMethod: string) => {
    const updated = invoices.map(inv => inv.id === invId ? { ...inv, paymentMethod: newMethod } : inv);
    setInvoices(updated);
    try {
    } catch (e) {}
    if (activeInvoice?.id === invId) {
      setActiveInvoice({ ...activeInvoice, paymentMethod: newMethod });
    }
    showToast(`Metode pembayaran diubah ke: ${newMethod}`);
  };

  const buildInvoiceWaMessage = (inv: any, tmp: any) => {
    if (!inv || !tmp) return '';
    const wo = workOrders.find((w: any) => w.id === inv.woId);
    const cust = customers.find((c: any) => c.id === inv.customerId)
      || customers.find((c: any) => c.id === wo?.customerId)
      || {
        name: inv.customerName || wo?.customerName || '',
        phone: inv.customerPhone || wo?.customerPhone || '',
        whatsapp: inv.customerWhatsapp || inv.whatsapp || wo?.customerWhatsapp || wo?.whatsapp || '',
        address: inv.customerAddress || wo?.customerAddress || wo?.address || ''
      };
    const unit = units.find((u: any) => u.id === wo?.unitId) || units.find((u: any) => u.customerId === (cust?.id || inv.customerId));

    const hasMultiUnits = wo?.units && wo.units.length > 1;
    const merekStr = hasMultiUnits
      ? `${wo.units.length} Unit: ` + wo.units.map((ui: any) => {
          const u = units.find((x: any) => x.id === ui.unitId);
          return `${u ? u.brand : 'AC'} (${u?.location || u?.pk || 'Unit'})`;
        }).join(', ')
      : (unit ? `${unit.brand} (${unit.model || unit.pk || 'Unit AC'})` : 'Unit AC');

    const jasaStr = hasMultiUnits
      ? wo.units.map((ui: any) => {
          const u = units.find((x: any) => x.id === ui.unitId);
          return `${u ? u.brand : 'AC'}: ${ui.serviceNames?.join(', ') || 'Servis'}`;
        }).join('; ')
      : (wo?.jobTypes ? wo.jobTypes.join(', ') : (wo?.jobType || 'Servis AC'));

    const rawMsg = String(tmp.content ?? '')
      .replace(/\[NAMA_PELANGGAN\]/g, cust?.name || '')
      .replace(/\[JENIS_JASA\]/g, jasaStr)
      .replace(/\[MEREK_UNIT\]/g, merekStr)
      .replace(/\[LOKASI_UNIT\]/g, hasMultiUnits ? `${wo.units.length} Lokasi Unit Pelanggan` : (unit?.location || ''))
      .replace(/\[TANGGAL\]/g, inv.date || '')
      .replace(/\[TANGGAL_SERVIS\]/g, wo?.scheduleDate || inv.date || '')
      .replace(/\[JAM_MULAI\]/g, wo?.startTime || '')
      .replace(/\[ALAMAT_PELANGGAN\]/g, cust?.address || '')
      .replace(/\[NAMA_SPAREPART\]/g, wo?.partsUsed?.map((p: any) => `${p.name} (x${p.qty})`).join(', ') || 'Suku cadang & material servis')
      .replace(/\[NOMOR_INVOICE\]/g, inv.id || '')
      .replace(/\[STATUS_INVOICE\]/g, inv.status || '')
      .replace(/\[METODE_BAYAR\]/g, inv.paymentMethod || '');

    const replaceInvoiceAmount = (message: string, token: string, amount: number) => {
      const formatted = formatIDR(amount || 0).replace(/^Rp\s*/i, 'Rp ');
      const amountOnly = formatted.replace(/^Rp\s*/i, '');
      return message
        .replace(new RegExp(`Rp\\s*\\[${token}\\]`, 'g'), formatted)
        .replace(new RegExp(`\\[${token}\\]`, 'g'), formatted.includes('Rp ') ? formatted : `Rp ${amountOnly}`);
    };
    const messageWithAmounts = replaceInvoiceAmount(
      replaceInvoiceAmount(
        replaceInvoiceAmount(rawMsg, 'TOTAL_BIAYA', inv.total || 0),
        'BIAYA_JASA',
        inv.subtotal || 0
      ),
      'BIAYA_SPAREPART',
      inv.partsFee || 0
    );

    return applyPaymentTemplateVars(messageWithAmounts, inv.paymentMethod, companySettings, { ensurePaymentInfo: true });
  };

  const sendInvoiceWa = async () => {
    const targetInv = liveActiveInvoice;
    if (!targetInv) {
      showToast('Pilih invoice terlebih dahulu.', 'error');
      return;
    }
    const invoiceWo = workOrders.find((wo: any) => wo.id === targetInv.woId);
    const cust = customers.find((c: any) => c.id === targetInv.customerId)
      || customers.find((c: any) => c.id === invoiceWo?.customerId)
      || {
        name: targetInv.customerName || invoiceWo?.customerName || '',
        phone: targetInv.customerPhone || invoiceWo?.customerPhone || '',
        whatsapp: targetInv.customerWhatsapp || targetInv.whatsapp || invoiceWo?.customerWhatsapp || invoiceWo?.whatsapp || '',
        address: targetInv.customerAddress || invoiceWo?.customerAddress || invoiceWo?.address || ''
      };
    const tmp = getInvoiceWaTemplate(selectedTemplateId);
    const message = buildInvoiceWaMessage(targetInv, tmp);
    const previewMessage = invoiceWaPreviewRef.current?.textContent?.trim();
    const finalMessage = previewMessage || message;
    const phoneNum = formatWhatsAppNumber(cust.whatsapp || cust.phone || targetInv.customerWhatsapp || targetInv.customerPhone || invoiceWo?.customerWhatsapp || invoiceWo?.whatsapp || invoiceWo?.customerPhone);
    if (!phoneNum) {
      showToast('Nomor WhatsApp pelanggan belum tersedia atau tidak valid.', 'error');
      return;
    }
    const waUrl = `https://wa.me/${phoneNum}?text=${encodeURIComponent(finalMessage)}`;
    const whatsappTab = window.open('about:blank', '_blank');
    if (!whatsappTab) {
      const link = document.createElement('a');
      link.href = waUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      link.remove();
    }

    if (autoDownloadInvoiceBeforeWa) {
      let pdfDownloaded = false;
      try {
        pdfDownloaded = await handleDownloadInvoicePdf(targetInv, true);
      } catch (error) {
        console.error('Gagal menyiapkan PDF invoice untuk WhatsApp:', error);
        showToast('PDF Invoice gagal diunduh. WhatsApp tetap dibuka.', 'error');
      }
      if (whatsappTab && !whatsappTab.closed) whatsappTab.location.href = waUrl;
      setShowWaModal(false);
      showToast(pdfDownloaded
        ? 'PDF Invoice diunduh. Silakan lampirkan (drag & drop) file PDF ke chat WhatsApp pelanggan.'
        : 'WhatsApp dibuka, tetapi PDF Invoice gagal diunduh otomatis. Silakan coba tombol download PDF.', pdfDownloaded ? 'info' : 'error');
      return;
    }

    if (whatsappTab && !whatsappTab.closed) whatsappTab.location.href = waUrl;
    setShowWaModal(false);
    showToast('Admin membuka WhatsApp untuk mengirim invoice fisik ke pelanggan...');
  };

  const currentWo = workOrders.find(w => w.id === liveActiveInvoice?.woId);
  const currentCust = customers.find(c => c.id === liveActiveInvoice?.customerId) || customers.find(c => c.id === currentWo?.customerId);
  const currentUnit = units.find(u => u.id === currentWo?.unitId) || units.find(u => u.customerId === (currentCust?.id || liveActiveInvoice?.customerId));

  // Build unique payment options per bank account (so multiple accounts or newly added accounts are always selectable!)
  const bankPaymentOptions = useMemo(
    () => buildBankPaymentOptions(companySettings),
    [companySettings]
  );

  return (
    <div className="space-y-6">
      {/* Header View & Tab Navigasi */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Invoice Fisik & Pembayaran (A5 Landscape)</h2>
          <p className="text-xs text-slate-500">Kelola tagihan, ubah status pembayaran, cetak fisik ukuran A5 Landscape (210×148mm), simpan/download PDF, dan kirim via WhatsApp.</p>
        </div>
        <div className="flex items-center space-x-2">
          {handleRefreshData && (
            <button
              type="button"
              onClick={handleRefreshData}
              disabled={isRefreshing}
              className="px-3 py-1.5 rounded-xl border border-slate-300 font-bold text-xs bg-white hover:bg-slate-50 text-slate-700 flex items-center space-x-1.5 transition-all shadow-xs cursor-pointer active:scale-95 disabled:opacity-75"
              title="Perbarui & Sinkronkan Seluruh Invoice Terbaru dari Work Order Selesai"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-cyan-600 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh Invoice</span>
            </button>
          )}
          <div className="bg-slate-100 p-1 rounded-xl flex items-center space-x-1 border border-slate-200">
            <button
              onClick={() => setViewTab('list')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center space-x-1.5 ${viewTab === 'list' ? 'bg-white text-cyan-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Daftar Tagihan</span>
            </button>
            <button
              onClick={() => {
                if (!activeInvoice && invoices.length > 0) setActiveInvoice(invoices[0]);
                setViewTab('preview_a5');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center space-x-1.5 ${viewTab === 'preview_a5' ? 'bg-cyan-600 text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Pratinjau Fisik A5</span>
            </button>
          </div>
        </div>
      </div>

      {/* TAB 1: TABEL DAFTAR SEMUA INVOICE */}
      {viewTab === 'list' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm overflow-x-auto no-print">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-400 uppercase font-semibold">
                <th className="pb-3">No. Invoice</th>
                <th className="pb-3">Pelanggan</th>
                <th className="pb-3">Tanggal / Tempo</th>
                <th className="pb-3">Total Tagihan</th>
                <th className="pb-3">Status Pembayaran</th>
                <th className="pb-3">Metode Bayar</th>
                <th className="pb-3 text-right">Aksi Fisik A5 & WhatsApp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map(inv => {
                const cust = customers.find(c => c.id === inv.customerId);
                const wo = workOrders.find(w => w.id === inv.woId);
                const u = units.find(x => x.id === wo?.unitId) || units.find(x => x.customerId === (cust?.id || inv.customerId));
                return (
                  <tr key={inv.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 font-mono font-bold text-cyan-700">
                      {inv.id}
                      <span className="block text-[10px] text-slate-400 font-normal">Ref: {inv.woId}</span>
                    </td>
                    <td className="py-3 font-bold text-slate-900">
                      {cust?.name || '-'}
                      <span className="block text-[10px] text-slate-500 font-normal">{cust?.phone || '-'}</span>
                      {wo?.units && wo.units.length > 1 ? (
                        <span className="inline-block mt-0.5 text-[9.5px] font-semibold text-cyan-800 bg-cyan-50 px-1.5 py-0.2 rounded border border-cyan-100">
                          {wo.units.length} Unit: {wo.units.map((ui: any) => units.find((x: any) => x.id === ui.unitId)?.brand || 'AC').join(', ')}
                        </span>
                      ) : u ? (
                        <span className="inline-block mt-0.5 text-[9.5px] font-semibold text-cyan-800 bg-cyan-50 px-1.5 py-0.2 rounded border border-cyan-100">
                          {u.brand} {u.model ? `(${u.model})` : ''} • {u.location || u.type}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3 text-slate-600">
                      <div>{inv.date}</div>
                      <div className="text-[10px] text-slate-400">Tempo: {inv.dueDate}</div>
                    </td>
                    <td className="py-3 font-black text-slate-900">{formatIDR(inv.total)}</td>
                    <td className="py-3">
                      <select 
                        value={inv.status} 
                        onChange={e => handleChangeStatus(inv.id, e.target.value)}
                        className={`px-2.5 py-1.5 rounded-xl font-bold text-xs border focus:outline-none transition-all ${inv.status === 'Lunas' ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : inv.status === 'Pending' ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-rose-50 text-rose-800 border-rose-300'}`}
                      >
                        <option value="Belum Lunas">Belum Lunas</option>
                        <option value="Pending">Pending</option>
                        <option value="Lunas">Lunas</option>
                      </select>
                    </td>
                    <td className="py-3">
                      {(() => {
                        const currentMethod = inv.paymentMethod || '';
                        const hasMatchingOpt = bankPaymentOptions.some((opt: any) => opt.value === currentMethod);
                        return (
                          <select 
                            value={currentMethod} 
                            onChange={e => handleChangePaymentMethod(inv.id, e.target.value)}
                            className="bg-slate-50 border border-slate-200 px-2.5 py-1.5 rounded-xl font-medium text-slate-700 focus:outline-none focus:border-cyan-500 text-xs max-w-[230px]"
                          >
                            {!hasMatchingOpt && currentMethod && (
                              <option value={currentMethod}>{currentMethod}</option>
                            )}
                            {bankPaymentOptions.map((opt: any) => (
                              <option key={opt.key} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        );
                      })()}
                    </td>
                    <td className="py-3 text-right">
                      <div className="flex items-center justify-end space-x-1.5">
                        {/* Tombol Cetak Fisik Langsung ke Printer */}
                        <button
                          type="button"
                          onClick={() => {
                            setActiveInvoice(inv);
                            handlePrintInvoice(inv, 'A5');
                          }}
                          className="px-2.5 py-1.5 bg-cyan-700 hover:bg-cyan-800 text-white rounded-lg shadow-xs flex items-center space-x-1 text-[11px] font-bold cursor-pointer transition-all"
                          title="Cetak Langsung Dokumen Invoice Fisik A5 ke Printer"
                        >
                          <Printer className="w-3.5 h-3.5 text-cyan-200" />
                          <span>Cetak</span>
                        </button>

                        {/* Tombol Lihat Invoice Fisik A5 */}
                        <button
                          onClick={() => handleOpenA5Modal(inv)}
                          className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg shadow-xs flex items-center space-x-1 text-[11px] font-bold cursor-pointer"
                          title="Lihat & Cetak Invoice Fisik A5 Landscape"
                        >
                          <FileText className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Fisik A5</span>
                        </button>

                        {/* Tombol Download PDF Langsung */}
                        <button
                          onClick={() => {
                            setActiveInvoice(inv);
                            handleDownloadInvoicePdf(inv);
                          }}
                          disabled={isDownloadingInvPdf}
                          className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg shadow-xs"
                          title="Simpan / Download PDF A5 Landscape"
                        >
                          <Download className="w-4 h-4" />
                        </button>

                        {/* Tombol Kirim WhatsApp */}
                        <button
                          onClick={() => openInvoiceWaModal(inv)}
                          className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg shadow-xs flex items-center space-x-1 text-[11px]"
                          title="Kirim Invoice ke WhatsApp Pelanggan"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">WA</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 2: PRATINJAU DOKUMEN FISIK A5 LANDSCAPE LANGSUNG DI LAYAR */}
      {viewTab === 'preview_a5' && activeInvoice && (
        <div className="space-y-4 no-print">
          {/* Toolbar Kontrol A5 Landscape */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center space-x-3">
              <label className="text-xs font-bold text-slate-700 whitespace-nowrap">Pilih Invoice:</label>
              <select
                value={activeInvoice.id}
                onChange={e => {
                  const found = invoices.find(i => i.id === e.target.value);
                  if (found) setActiveInvoice(found);
                }}
                className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-bold text-cyan-900 focus:outline-none focus:border-cyan-500"
              >
                {invoices.map(inv => {
                  const c = customers.find(x => x.id === inv.customerId);
                  return (
                    <option key={inv.id} value={inv.id}>
                      {inv.id} - {c?.name || 'Customer'} ({formatIDR(inv.total)} - {inv.status})
                    </option>
                  );
                })}
              </select>
              <div className="flex items-center space-x-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
                <button
                  type="button"
                  onClick={() => setPrintPaperSize('A5')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${printPaperSize === 'A5' ? 'bg-white text-cyan-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  A5 Lanskap
                </button>
                <button
                  type="button"
                  onClick={() => setPrintPaperSize('A4')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${printPaperSize === 'A4' ? 'bg-white text-cyan-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                >
                  A4 Potret
                </button>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={() => setShowPrinterGuide(true)}
                className="bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 px-3 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer"
                title="Buka panduan koneksi printer fisik & background graphics"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-cyan-700"/>
                <span>Panduan Printer</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintInvoice(activeInvoice, printPaperSize)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold shadow-sm flex items-center space-x-1.5 cursor-pointer"
                title={`Cetak langsung lembar Invoice Fisik (${printPaperSize}) ke printer`}
              >
                <Printer className="w-3.5 h-3.5 text-cyan-400" />
                <span>Cetak Fisik ({printPaperSize})</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadInvoicePdf()}
                disabled={isDownloadingInvPdf}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm flex items-center space-x-1.5 disabled:opacity-60 cursor-pointer"
              >
                {isDownloadingInvPdf ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{isDownloadingInvPdf ? 'Menyimpan...' : 'Simpan PDF A5'}</span>
              </button>
              <button
                type="button"
                onClick={() => openInvoiceWaModal(activeInvoice)}
                className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-xs font-bold shadow-sm flex items-center space-x-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Kirim WA</span>
              </button>
            </div>
          </div>

          {/* Area Kertas A5 Landscape */}
          <div className="bg-slate-200/80 p-4 md:p-8 rounded-2xl border border-slate-300 flex justify-center items-center overflow-x-auto">
            <div className="shadow-2xl">
              <InvoiceDocumentA5Landscape
                ref={invoiceSheetRef}
                invoice={activeInvoice}
                customer={currentCust}
                workOrder={currentWo}
                unit={currentUnit}
                companySettings={companySettings}
                formatIDR={formatIDR}
                units={units}
                customers={customers}
                workOrders={workOrders}
                technicians={technicians}
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAL LIHAT & CETAK INVOICE FISIK A5 LANDSCAPE */}
      {showDetailModal && activeInvoice && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-3 md:p-6 no-print overflow-y-auto">
          <div className="bg-slate-100 rounded-3xl max-w-4xl w-full p-6 space-y-4 shadow-2xl my-auto max-h-[95vh] flex flex-col border border-slate-300">
            {/* Modal Header */}
            <div className="flex justify-between items-center pb-3 border-b border-slate-300 shrink-0">
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-cyan-700 text-white flex items-center justify-center shadow-xs">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-slate-900 text-base">Pratinjau Dokumen Invoice Fisik (A5 Landscape)</h3>
                  <p className="text-[11px] text-slate-500 font-mono">
                    Ukuran 210mm × 148mm • Siap Cetak Fisik & Simpan sebagai PDF
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDetailModal(false)}
                className="text-slate-400 hover:text-slate-600 transition-colors p-1"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            {/* Modal Scrollable Body: Kertas A5 Landscape */}
            <div className="overflow-auto py-2 flex justify-center items-center bg-slate-200/70 rounded-2xl p-4 border border-slate-300">
              <div className="shadow-2xl">
                <InvoiceDocumentA5Landscape
                  ref={modalInvoiceRef}
                  invoice={activeInvoice}
                  customer={currentCust}
                  workOrder={currentWo}
                  unit={currentUnit}
                  companySettings={companySettings}
                  formatIDR={formatIDR}
                  units={units}
                  customers={customers}
                  workOrders={workOrders}
                  technicians={technicians}
                />
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div className="pt-2 flex flex-wrap justify-between items-center gap-3 border-t border-slate-300 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center space-x-2">
                  <span className="text-xs text-slate-600">Status:</span>
                  <select 
                    value={activeInvoice.status} 
                    onChange={e => handleChangeStatus(activeInvoice.id, e.target.value)}
                    className={`px-2.5 py-1 rounded-lg font-bold text-xs border focus:outline-none ${activeInvoice.status === 'Lunas' ? 'bg-emerald-50 text-emerald-800 border-emerald-300' : activeInvoice.status === 'Pending' ? 'bg-amber-50 text-amber-800 border-amber-300' : 'bg-rose-50 text-rose-800 border-rose-300'}`}
                  >
                    <option value="Belum Lunas">Belum Lunas</option>
                    <option value="Pending">Pending</option>
                    <option value="Lunas">Lunas</option>
                  </select>
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-xs text-slate-600">Metode Bayar:</span>
                  {(() => {
                    const currentMethod = activeInvoice.paymentMethod || '';
                    const hasMatchingOpt = bankPaymentOptions.some((opt: any) => opt.value === currentMethod);
                    return (
                      <select
                        value={currentMethod}
                        onChange={e => handleChangePaymentMethod(activeInvoice.id, e.target.value)}
                        className="bg-white border border-slate-300 px-2.5 py-1 rounded-lg font-semibold text-slate-700 focus:outline-none focus:border-cyan-500 text-xs max-w-[210px]"
                      >
                        {!hasMatchingOpt && currentMethod && (
                          <option value={currentMethod}>{currentMethod}</option>
                        )}
                        {bankPaymentOptions.map((opt: any) => (
                          <option key={opt.key} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    );
                  })()}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowPrinterGuide(true)}
                  className="px-3.5 py-2 rounded-xl border border-cyan-300 bg-cyan-50 hover:bg-cyan-100 text-cyan-900 font-bold text-xs flex items-center space-x-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4 text-cyan-700"/>
                  <span>Panduan Printer</span>
                </button>
                <div className="flex items-center space-x-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setPrintPaperSize('A5')}
                    className={`px-2 py-1 rounded-lg text-xs font-bold transition-all ${printPaperSize === 'A5' ? 'bg-white text-cyan-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    A5 Lanskap
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintPaperSize('A4')}
                    className={`px-2 py-1 rounded-lg text-xs font-bold transition-all ${printPaperSize === 'A4' ? 'bg-white text-cyan-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    A4 Potret
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDetailModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs bg-white hover:bg-slate-50 cursor-pointer"
                >
                  Tutup
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintInvoice(activeInvoice, printPaperSize)}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 cursor-pointer"
                  title={`Cetak dokumen Invoice (${printPaperSize}) ke printer fisik`}
                >
                  <Printer className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Cetak Fisik ({printPaperSize})</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadInvoicePdf(activeInvoice)}
                  disabled={isDownloadingInvPdf}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 disabled:opacity-60 cursor-pointer"
                >
                  {isDownloadingInvPdf ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{isDownloadingInvPdf ? 'Menyimpan PDF...' : 'Simpan / Download PDF A5'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL KIRIM INVOICE WHATSAPP */}
      {showWaModal && liveActiveInvoice && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 no-print">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <h3 className="font-black text-slate-900 text-base">Admin Mengirim Invoice Fisik via WhatsApp</h3>
              <button type="button" onClick={() => setShowWaModal(false)} className="text-slate-400 hover:text-slate-600">
                <XCircle className="w-6 h-6" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Metode Pembayaran / Rekening Tujuan ({liveActiveInvoice.id})</label>
                {(() => {
                  const currentMethod = liveActiveInvoice.paymentMethod || '';
                  const hasMatchingOpt = bankPaymentOptions.some((opt: any) => opt.value === currentMethod);
                  return (
                    <select
                      value={currentMethod}
                      onChange={e => handleChangePaymentMethod(liveActiveInvoice.id, e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-semibold text-slate-700 focus:outline-none focus:border-cyan-500"
                    >
                      {!hasMatchingOpt && currentMethod && (
                        <option value={currentMethod}>{currentMethod}</option>
                      )}
                      {bankPaymentOptions.map((opt: any) => (
                        <option key={opt.key} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  );
                })()}
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Pilih Template Pesan Invoice</label>
                <select value={selectedTemplateId} onChange={e => {
                  setSelectedTemplateId(e.target.value);
                  const selectedTemplate = invoiceWaTemplates.find((template: any) => template.id === e.target.value);
                  if (selectedTemplate?.id === PAID_INVOICE_WA_TEMPLATE.id || selectedTemplate?.title === PAID_INVOICE_WA_TEMPLATE.title) {
                    setAutoDownloadInvoiceBeforeWa(true);
                  }
                }} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                  {invoiceWaTemplates.map((t: any) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Preview Isi Pesan WhatsApp:</label>
                <div ref={invoiceWaPreviewRef} className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 font-mono text-[11px] text-slate-700 whitespace-pre-wrap max-h-48 overflow-y-auto">
                  {buildInvoiceWaMessage(liveActiveInvoice, getInvoiceWaTemplate(selectedTemplateId))}
                </div>
              </div>
            </div>
            <label className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900">
              <input type="checkbox" checked={autoDownloadInvoiceBeforeWa} onChange={event => setAutoDownloadInvoiceBeforeWa(event.target.checked)} className="h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500" />
              <span>Otomatis download PDF Invoice A5 sebelum buka WhatsApp</span>
            </label>
            <div className="pt-2 flex justify-end space-x-2">
              <button type="button" onClick={() => setShowWaModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs">Batal</button>
              <button type="button" onClick={sendInvoiceWa} disabled={isDownloadingInvPdf} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 disabled:cursor-wait disabled:opacity-70">
                <Send className="w-4 h-4" />
                <span>Buka WhatsApp Sekarang</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* On-demand synchronous printing is handled directly via printReactDocument */}

      {/* MODAL PANDUAN CETAK PRINTER FISIK */}
      <PrinterGuideModal
        isOpen={showPrinterGuide}
        onClose={() => setShowPrinterGuide(false)}
        docType="Invoice"
      />
    </div>
  );
}

// ==========================================
// 14. REPORTS VIEW
// ==========================================
function ReportsView({ workOrders, units, invoices, expenses = [], formatIDR }: any) {
  const currentWibYear = getCurrentWibYear();
  const [selectedYear, setSelectedYear] = useState(currentWibYear);
  const [selectedMonth, setSelectedMonth] = useState('all');
  const financialYears = getFinancialYears([
    ...workOrders.map((wo: any) => getWorkOrderDate(wo)),
    ...invoices.map((invoice: any) => getPaidIncomeDate(invoice)),
    ...expenses.map((expense: any) => expense.date)
  ]);
  useEffect(() => setSelectedYear(currentWibYear), [currentWibYear]);
  const periodLabel = `${selectedMonth === 'all' ? 'Semua Bulan' : FINANCIAL_MONTHS[Number(selectedMonth) - 1]} ${selectedYear}`;
  const paidInvoices = invoices.filter((invoice: any) => invoice.status === 'Lunas' && financeDateMatchesYearMonth(getPaidIncomeDate(invoice), selectedYear, selectedMonth));
  const periodExpenses = expenses.filter((expense: any) => financeDateMatchesYearMonth(expense.date, selectedYear, selectedMonth));
  const totalRevenue = paidInvoices.reduce((sum: number, invoice: any) => sum + (Number(invoice.total) || 0), 0);
  const totalExpenses = periodExpenses.reduce((sum: number, expense: any) => sum + (Number(expense.amount) || 0), 0);
  const profitExpenses = periodExpenses.filter((expense: any) => FINANCIAL_PROFIT_EXPENSE_CATEGORIES.includes(expense.category)).reduce((sum: number, expense: any) => sum + (Number(expense.amount) || 0), 0);
  const profitShare = periodExpenses.filter((expense: any) => expense.category === 'Komisi teknisi').reduce((sum: number, expense: any) => sum + (Number(expense.amount) || 0), 0);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Laporan & Analitik Operasional</h2>
        <p className="text-xs text-slate-500">Ringkasan pendapatan, volume pekerjaan, dan analitik servis HVAC.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <select aria-label="Filter tahun" value={selectedYear} onChange={event => setSelectedYear(Number(event.target.value))} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold">{financialYears.map(year => <option key={year} value={year}>{year}</option>)}</select>
        <select aria-label="Filter bulan" value={selectedMonth} onChange={event => setSelectedMonth(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"><option value="all">Semua Bulan</option>{FINANCIAL_MONTHS.map((month, index) => <option key={month} value={String(index + 1).padStart(2, '0')}>{month}</option>)}</select>
        <span className="self-center text-xs text-slate-500">Filter hanya mengubah tampilan; data transaksi tetap tersimpan.</span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Pendapatan Lunas · {periodLabel}</p>
          <p className="text-2xl font-black text-emerald-600">{formatIDR(totalRevenue)}</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Total Pengeluaran</p>
          <p className="text-2xl font-black text-rose-600">{formatIDR(totalExpenses)}</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Laba Bersih</p>
          <p className="text-2xl font-black text-slate-900">{formatIDR(totalRevenue - profitExpenses)}</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Bagi Hasil & Komisi</p>
          <p className="text-2xl font-black text-cyan-700">{formatIDR(profitShare)}</p>
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Total Work Orders</p>
          <p className="text-2xl font-black text-slate-900">{workOrders.length}</p>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-xs font-bold text-slate-400 uppercase">Unit AC Terdaftar</p>
          <p className="text-2xl font-black text-cyan-600">{units.length}</p>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 15. SETTINGS VIEW (ROLE MANAGER CONTROL & DATA MAINTENANCE)
// ==========================================
function SettingsView({
  companySettings,
  setCompanySettings,
  handleResetDemo,
  handleClearAll,
  handleClearTransactions,
  customersCount = 0,
  unitsCount = 0,
  workOrdersCount = 0,
  invoicesCount = 0,
  inventoryCount = 0,
  discountsCount = 0,
  showToast,
  todayStr,
  systemDateInfo,
  handleForceSaveDatabase,
  handleExportDatabase,
  handleImportDatabase,
  lastSavedTime
}: any) {
  // Date & Time settings state
  const [dateMode, setDateMode] = useState<'auto' | 'custom'>(() => {
    return companySettings?.dateMode || 'auto';
  });
  const [customDate, setCustomDate] = useState<string>(() => {
    return companySettings?.customDate || todayStr || '2026-10-29';
  });
  const [customTime, setCustomTime] = useState<string>(() => {
    return companySettings?.customTime || '12:00';
  });

  const [form, setForm] = useState({
    name: companySettings?.name || '',
    phone: companySettings?.phone || '',
    whatsapp: companySettings?.whatsapp || '',
    email: companySettings?.email || '',
    address: companySettings?.address || '',
    city: companySettings?.city || 'Jakarta Selatan, DKI Jakarta',
    logoUrl: companySettings?.logoUrl || ''
  });

  useEffect(() => {
    if (companySettings) {
      setDateMode(companySettings.dateMode || 'auto');
      if (companySettings.customDate) {
        setCustomDate(companySettings.customDate);
      }
      if (companySettings.customTime) {
        setCustomTime(companySettings.customTime);
      }
      setForm({
        name: companySettings.name || '',
        phone: companySettings.phone || '',
        whatsapp: companySettings.whatsapp || '',
        email: companySettings.email || '',
        address: companySettings.address || '',
        city: companySettings.city || 'Jakarta Selatan, DKI Jakarta',
        logoUrl: companySettings.logoUrl || ''
      });
    }
  }, [companySettings]);

  const handleLogoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      showToast('Ukuran berkas logo terlalu besar! Maksimal 2 MB.', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const result = event.target?.result as string;
      const updatedForm = { ...form, logoUrl: result };
      setForm(updatedForm);
      const updatedSettings = { ...companySettings, ...updatedForm };
      setCompanySettings(updatedSettings);
      try {
      } catch (err) {
        console.error(err);
      }
      showToast('Logo berhasil diunggah dan langsung aktif di seluruh sistem!');
    };
    reader.readAsDataURL(file);
  };

  const handleApplyLogoUrl = (url: string) => {
    const updatedForm = { ...form, logoUrl: url };
    setForm(updatedForm);
    const updatedSettings = { ...companySettings, ...updatedForm };
    setCompanySettings(updatedSettings);
    try {
    } catch (err) {
      console.error(err);
    }
    showToast(url ? 'Logo berhasil diperbarui!' : 'Logo kustom dihapus (kembali ke default).', 'info');
  };

  const [bankAccounts, setBankAccounts] = useState<any[]>(() => {
    return companySettings?.bankAccounts || INITIAL_COMPANY_SETTINGS.bankAccounts;
  });

  useEffect(() => {
    if (companySettings?.bankAccounts) {
      setBankAccounts(companySettings.bankAccounts);
    }
  }, [companySettings]);

  const [showBankModal, setShowBankModal] = useState(false);
  const [editingBankId, setEditingBankId] = useState<string | null>(null);
  const [bankForm, setBankForm] = useState({
    bankName: 'BCA',
    customBankName: '',
    accountNumber: '',
    accountHolder: companySettings?.name || 'PT Coolpro Solusi Servisindo',
    notes: 'Rekening Pembayaran Pelanggan',
    isPrimary: false
  });

  const openAddBankModal = () => {
    setEditingBankId(null);
    setBankForm({
      bankName: 'BCA',
      customBankName: '',
      accountNumber: '',
      accountHolder: form.name || companySettings?.name || 'PT Coolpro Solusi Servisindo',
      notes: 'Rekening Pembayaran',
      isPrimary: bankAccounts.length === 0
    });
    setShowBankModal(true);
  };

  const openEditBankModal = (acc: any) => {
    setEditingBankId(acc.id);
    const commonBanks = ['BCA', 'Mandiri', 'BNI', 'BRI', 'BSI', 'Bank DKI', 'CIMB Niaga', 'Permata'];
    const isCustom = !commonBanks.includes(acc.bankName);
    setBankForm({
      bankName: isCustom ? 'Lainnya' : acc.bankName,
      customBankName: isCustom ? acc.bankName : '',
      accountNumber: acc.accountNumber || '',
      accountHolder: acc.accountHolder || '',
      notes: acc.notes || '',
      isPrimary: !!acc.isPrimary
    });
    setShowBankModal(true);
  };

  const handleSaveBank = (e: React.FormEvent) => {
    e.preventDefault();
    const finalBankName = bankForm.bankName === 'Lainnya'
      ? (bankForm.customBankName.trim() || 'Bank')
      : bankForm.bankName;

    if (!bankForm.accountNumber.trim()) {
      showToast('Nomor rekening tidak boleh kosong!', 'error');
      return;
    }
    if (!bankForm.accountHolder.trim()) {
      showToast('Nama pemilik rekening (atas nama) tidak boleh kosong!', 'error');
      return;
    }

    let updatedList: any[] = [];
    if (editingBankId) {
      updatedList = bankAccounts.map(b => {
        if (b.id === editingBankId) {
          return {
            ...b,
            bankName: finalBankName,
            accountNumber: bankForm.accountNumber.trim(),
            accountHolder: bankForm.accountHolder.trim(),
            notes: bankForm.notes.trim(),
            isPrimary: bankForm.isPrimary
          };
        }
        return bankForm.isPrimary ? { ...b, isPrimary: false } : b;
      });
    } else {
      const newAcc = {
        id: generateUniqueTimestampId(bankAccounts, 'BANK', 4),
        bankName: finalBankName,
        accountNumber: bankForm.accountNumber.trim(),
        accountHolder: bankForm.accountHolder.trim(),
        notes: bankForm.notes.trim(),
        isPrimary: bankForm.isPrimary || bankAccounts.length === 0
      };
      if (newAcc.isPrimary) {
        updatedList = bankAccounts.map(b => ({ ...b, isPrimary: false }));
        updatedList.push(newAcc);
      } else {
        updatedList = [...bankAccounts, newAcc];
      }
    }

    if (!updatedList.some(b => b.isPrimary) && updatedList.length > 0) {
      updatedList[0].isPrimary = true;
    }

    setBankAccounts(updatedList);
    const updatedSettings = {
      ...companySettings,
      ...form,
      bankAccounts: updatedList
    };
    setCompanySettings(updatedSettings);
    try {
    } catch (err) {
      console.error(err);
    }
    setShowBankModal(false);
    showToast(editingBankId ? 'Rekening bank berhasil diperbarui!' : 'Rekening bank baru berhasil ditambahkan dan otomatis tampil di Invoice!');
  };

  const handleDeleteBank = (id: string) => {
    if (bankAccounts.length <= 1) {
      showToast('Minimal harus ada 1 rekening untuk dicantumkan di Invoice!', 'error');
      return;
    }
    const filtered = bankAccounts.filter(b => b.id !== id);
    if (!filtered.some(b => b.isPrimary) && filtered.length > 0) {
      filtered[0].isPrimary = true;
    }
    setBankAccounts(filtered);
    const updatedSettings = {
      ...companySettings,
      ...form,
      bankAccounts: filtered
    };
    setCompanySettings(updatedSettings);
    try {
    } catch (err) {
      console.error(err);
    }
    showToast('Rekening bank berhasil dihapus.');
  };

  const handleSetPrimaryBank = (id: string) => {
    const updatedList = bankAccounts.map(b => ({
      ...b,
      isPrimary: b.id === id
    }));
    setBankAccounts(updatedList);
    const updatedSettings = {
      ...companySettings,
      ...form,
      bankAccounts: updatedList
    };
    setCompanySettings(updatedSettings);
    try {
    } catch (err) {
      console.error(err);
    }
    showToast('Rekening utama berhasil diperbarui!');
  };

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    type: 'reset' | 'clear_all' | 'clear_transactions' | null;
    title: string;
    description: string;
    actionText: string;
    isDanger: boolean;
  }>({
    isOpen: false,
    type: null,
    title: '',
    description: '',
    actionText: '',
    isDanger: false
  });

  const handleSaveDateTime = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (dateMode === 'custom' && !customDate) {
      showToast('Silakan pilih tanggal untuk mode manual!', 'error');
      return;
    }
    const updated = {
      ...companySettings,
      dateMode,
      customDate: dateMode === 'custom' ? customDate : '',
      customTime: dateMode === 'custom' ? (customTime || '12:00') : ''
    };
    setCompanySettings(updated);
    try {
    } catch (err) {
      console.error(err);
    }
    showToast(
      dateMode === 'auto'
        ? 'Waktu sistem diatur ke Otomatis Realtime (WIB - Asia/Jakarta)!'
        : `Waktu sistem diatur ke Manual: ${customDate} ${customTime || '12:00'} WIB!`
    );
  };

  const handleResetToAuto = () => {
    setDateMode('auto');
    setCustomDate('');
    const updated = {
      ...companySettings,
      dateMode: 'auto',
      customDate: '',
      customTime: ''
    };
    setCompanySettings(updated);
    try {
    } catch (err) {
      console.error(err);
    }
    showToast('Waktu sistem berhasil dikembalikan ke Otomatis Realtime (Asia/Jakarta, WIB)!');
  };

  const handleSaveCompany = (e) => {
    e.preventDefault();
    const updated = {
      ...companySettings,
      ...form,
      bankAccounts: bankAccounts,
      dateMode,
      customDate: dateMode === 'custom' ? customDate : '',
      customTime: dateMode === 'custom' ? (customTime || '12:00') : ''
    };
    setCompanySettings(updated);
    try {
    } catch (err) {
      console.error(err);
    }
    showToast('Profil & informasi perusahaan berhasil diperbarui!');
  };

  const handleConfirmAction = () => {
    if (confirmModal.type === 'reset') {
      handleResetDemo();
    } else if (confirmModal.type === 'clear_all') {
      handleClearAll();
    } else if (confirmModal.type === 'clear_transactions') {
      handleClearTransactions();
    }
    setConfirmModal({ isOpen: false, type: null, title: '', description: '', actionText: '', isDanger: false });
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header with Manager Badge */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-slate-900 to-slate-800 text-white p-6 rounded-2xl shadow-lg">
        <div>
          <div className="flex items-center space-x-2">
            <span className="text-[10px] uppercase tracking-widest bg-cyan-500/20 text-cyan-400 font-bold px-2.5 py-0.5 rounded-full border border-cyan-500/30">
              Hak Akses Manager
            </span>
            <span className="text-xs text-slate-400">Super Administrator Sistem</span>
          </div>
          <h2 className="text-2xl font-black mt-1">Pengaturan Perusahaan & Sistem Database</h2>
          <p className="text-slate-300 text-xs mt-1">
            Kelola profil resmi perusahaan, audit ringkasan data, dan kontrol pemeliharaan reset data demo atau pembersihan data operasional.
          </p>
        </div>
        <div className="flex items-center space-x-2 bg-slate-800/80 border border-slate-700 px-3.5 py-2 rounded-xl text-xs text-emerald-400 font-bold">
          <ShieldCheck className="w-4 h-4" />
          <span>Sistem Siap Digunakan</span>
        </div>
      </div>

      {/* Database Overview Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Pelanggan CRM</p>
          <p className="text-xl font-black text-slate-900">{customersCount}</p>
          <p className="text-[10px] text-cyan-600 font-semibold">Tersimpan</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Unit AC Terdaftar</p>
          <p className="text-xl font-black text-slate-900">{unitsCount}</p>
          <p className="text-[10px] text-blue-600 font-semibold">Unit Aktif</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Work Orders</p>
          <p className="text-xl font-black text-amber-600">{workOrdersCount}</p>
          <p className="text-[10px] text-slate-500 font-semibold">Total WO</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Invoices</p>
          <p className="text-xl font-black text-emerald-600">{invoicesCount}</p>
          <p className="text-[10px] text-slate-500 font-semibold">Tagihan</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Sparepart</p>
          <p className="text-xl font-black text-purple-600">{inventoryCount}</p>
          <p className="text-[10px] text-slate-500 font-semibold">Item Stok</p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm space-y-1">
          <p className="text-[10px] font-bold text-slate-400 uppercase">Kupon Diskon</p>
          <p className="text-xl font-black text-rose-600">{discountsCount}</p>
          <p className="text-[10px] text-slate-500 font-semibold">Promo Aktif</p>
        </div>
      </div>

      {/* Pengaturan Tanggal & Jam Sistem Operasional Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 gap-2">
          <div className="flex items-center space-x-2">
            <Clock className="w-5 h-5 text-cyan-600" />
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Pengaturan Tanggal & Waktu Sistem Operasional</h3>
              <p className="text-[11px] text-slate-500">
                Pilih mode tanggal & jam: <b>Otomatis Realtime (Asia/Jakarta WIB)</b> atau <b>Manual (Simulasi)</b>. Menentukan acuan Dashboard, Pengingat Cuci 3 Bulan, dan Kalender Penjadwalan.
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border flex items-center space-x-1 ${
              dateMode === 'auto' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' : 'bg-amber-100 text-amber-800 border-amber-200'
            }`}>
              <span className={`w-2 h-2 rounded-full ${dateMode === 'auto' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`}></span>
              <span>{dateMode === 'auto' ? 'Otomatis Realtime Aktif' : 'Mode Manual (Simulasi)'}</span>
            </span>
          </div>
        </div>

        <form onSubmit={handleSaveDateTime} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Mode 1: Otomatis Realtime */}
            <div 
              onClick={() => setDateMode('auto')}
              className={`p-4 rounded-2xl border-2 transition-all cursor-pointer space-y-2.5 ${
                dateMode === 'auto' 
                  ? 'bg-cyan-50/70 border-cyan-500 shadow-sm ring-1 ring-cyan-500/30' 
                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${dateMode === 'auto' ? 'border-cyan-600' : 'border-slate-400'}`}>
                    {dateMode === 'auto' && <div className="w-2 h-2 rounded-full bg-cyan-600"></div>}
                  </div>
                  <span className="font-bold text-slate-900 text-xs">1. Mode Otomatis Realtime (WIB)</span>
                </div>
                <span className="text-[9px] font-black bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded uppercase">Rekomendasi</span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Sistem membaca jam dan tanggal saat ini secara langsung dari waktu perangkat/server (Asia/Jakarta, WIB). Jam berdetak realtime setiap detik dan tidak membeku pada tanggal lama.
              </p>
              <div className="p-2.5 bg-white rounded-xl border border-slate-200 text-xs font-mono">
                <span className="text-[10px] text-slate-400 block uppercase font-bold">Waktu Realtime Sekarang:</span>
                <span className="font-bold text-cyan-800">{systemDateInfo?.fullDateLabel}</span>
                <span className="text-slate-500 ml-2">(<LiveClockTime isRealtime={systemDateInfo?.isRealtime ?? true} staticTime={systemDateInfo?.timeStr || '12:00:00'} />)</span>
              </div>
            </div>

            {/* Mode 2: Manual / Simulasi */}
            <div 
              onClick={() => setDateMode('custom')}
              className={`p-4 rounded-2xl border-2 transition-all cursor-pointer space-y-2.5 ${
                dateMode === 'custom' 
                  ? 'bg-amber-50/70 border-amber-500 shadow-sm ring-1 ring-amber-500/30' 
                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <div className={`w-4 h-4 rounded-full border-2 flex items-center justify-center ${dateMode === 'custom' ? 'border-amber-600' : 'border-slate-400'}`}>
                    {dateMode === 'custom' && <div className="w-2 h-2 rounded-full bg-amber-600"></div>}
                  </div>
                  <span className="font-bold text-slate-900 text-xs">2. Mode Manual / Kustom (Simulasi)</span>
                </div>
                <span className="text-[9px] font-black bg-amber-100 text-amber-800 px-2 py-0.5 rounded uppercase">Kustom</span>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                Tentukan tanggal & jam spesifik secara manual. Cocok untuk simulasi pengujian pengingat cuci 3 bulan, melihat jadwal masa depan, atau audit riwayat.
              </p>
              
              <div className="grid grid-cols-2 gap-2 pt-1" onClick={e => e.stopPropagation()}>
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-0.5">Tanggal Kustom *</label>
                  <input
                    type="date"
                    value={customDate}
                    onChange={e => {
                      setCustomDate(e.target.value);
                      setDateMode('custom');
                    }}
                    className="w-full bg-white border border-slate-300 p-2 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-0.5">Jam Kustom</label>
                  <input
                    type="time"
                    value={customTime}
                    onChange={e => {
                      setCustomTime(e.target.value);
                      setDateMode('custom');
                    }}
                    className="w-full bg-white border border-slate-300 p-2 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
            <div className="flex items-center space-x-2">
              <span className="text-[11px] text-slate-500 font-medium">Shortcut Cepat:</span>
              <button
                type="button"
                onClick={handleResetToAuto}
                className="text-[10px] font-bold bg-slate-100 hover:bg-slate-200 text-slate-700 px-2.5 py-1 rounded-lg border border-slate-200 transition-colors cursor-pointer"
              >
                Gunakan Realtime Hari Ini
              </button>
            </div>
            
            <div className="flex items-center space-x-2">
              {dateMode === 'custom' && (
                <button
                  type="button"
                  onClick={handleResetToAuto}
                  className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-all cursor-pointer"
                >
                  Kembalikan ke Otomatis
                </button>
              )}
              <button
                type="submit"
                className="px-5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-xl text-xs shadow-md transition-all flex items-center space-x-1.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Pengaturan Waktu</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Logo & Visual Branding Perusahaan Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 gap-2">
          <div className="flex items-center space-x-2">
            <ImageIcon className="w-5 h-5 text-cyan-600" />
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Logo & Visual Branding Perusahaan</h3>
              <p className="text-[11px] text-slate-500">Logo otomatis ditampilkan pada Header Aplikasi, Kop Surat Fisik SPK (A4), Invoice Tagihan, dan Interface Mobile Tim.</p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            {form.logoUrl ? (
              <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full border border-emerald-200 flex items-center space-x-1">
                <CheckCircle2 className="w-3 h-3" />
                <span>Logo Aktif</span>
              </span>
            ) : (
              <span className="text-[10px] font-bold bg-slate-100 text-slate-600 px-2.5 py-1 rounded-full border border-slate-200">
                Ikon Bawaan (Default)
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          {/* Kolom Kiri: Pratinjau Logo Realtime */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-col items-center justify-center text-center space-y-3">
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-500">Pratinjau Logo Aktif</span>
            
            <div className="w-28 h-28 rounded-2xl border-2 border-slate-200 bg-white shadow-inner flex items-center justify-center p-2.5 overflow-hidden relative">
              {form.logoUrl ? (
                <img
                  src={form.logoUrl}
                  alt="Logo Perusahaan"
                  className="max-h-full max-w-full object-contain"
                />
              ) : (
                <div className="text-center text-slate-400 flex flex-col items-center">
                  <Wrench className="w-10 h-10 text-cyan-500 mb-1" />
                  <span className="text-[10px] font-semibold text-slate-400">Default Ikon</span>
                </div>
              )}
            </div>

            {/* Simulasi Tampilan Real di Header & SPK */}
            <div className="w-full space-y-2 pt-2 border-t border-slate-200 text-left">
              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wide text-center">Simulasi Tampilan</p>
              
              {/* Mini Header Preview */}
              <div className="bg-slate-900 p-2 rounded-xl flex items-center space-x-2 text-white text-[10px]">
                {form.logoUrl ? (
                  <div className="w-6 h-6 bg-slate-800 p-0.5 rounded border border-slate-700 flex items-center justify-center shrink-0">
                    <img src={form.logoUrl} alt="logo" className="max-h-full max-w-full object-contain" />
                  </div>
                ) : (
                  <div className="w-6 h-6 bg-cyan-500 p-1 rounded text-slate-900 flex items-center justify-center shrink-0">
                    <Wrench className="w-3.5 h-3.5" />
                  </div>
                )}
                <div className="truncate">
                  <p className="font-bold text-cyan-400 truncate">{form.name || 'Coolpro AC'}</p>
                  <p className="text-[8px] text-slate-400">Header Bar</p>
                </div>
              </div>

              {/* Mini SPK A4 Preview */}
              <div className="bg-white border border-slate-300 p-2 rounded-xl flex items-center space-x-2 text-slate-900 text-[10px] shadow-sm">
                {form.logoUrl ? (
                  <div className="w-7 h-7 border border-slate-200 p-0.5 rounded bg-white flex items-center justify-center shrink-0">
                    <img src={form.logoUrl} alt="logo" className="max-h-full max-w-full object-contain" />
                  </div>
                ) : (
                  <div className="w-7 h-7 bg-slate-900 p-1 rounded text-cyan-400 flex items-center justify-center shrink-0">
                    <Wrench className="w-3.5 h-3.5" />
                  </div>
                )}
                <div className="truncate">
                  <p className="font-black uppercase text-[9px] truncate">{form.name || 'COOLPRO AC'}</p>
                  <p className="text-[8px] text-cyan-800 font-semibold">Kop Surat SPK A4</p>
                </div>
              </div>
            </div>
          </div>

          {/* Kolom Kanan: Pilihan Input & Upload Logo */}
          <div className="md:col-span-2 space-y-4 text-xs">
            {/* 1. Unggah Berkas File Gambar */}
            <div className="space-y-1.5">
              <label className="font-bold text-slate-800 flex items-center space-x-1.5">
                <Upload className="w-4 h-4 text-cyan-600" />
                <span>1. Unggah File Gambar Logo dari Komputer/HP</span>
              </label>
              
              <div className="relative border-2 border-dashed border-slate-300 hover:border-cyan-500 bg-slate-50/60 hover:bg-cyan-50/20 rounded-2xl p-5 text-center transition-all cursor-pointer group">
                <input
                  type="file"
                  accept="image/png, image/jpeg, image/jpg, image/svg+xml, image/webp"
                  onChange={handleLogoFileUpload}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                />
                <div className="flex flex-col items-center justify-center space-y-2 pointer-events-none">
                  <div className="w-10 h-10 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <Upload className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-bold text-slate-800 text-xs">Klik untuk memilih file logo atau seret ke sini</p>
                    <p className="text-[10px] text-slate-400 mt-0.5">Format: PNG (transparan disarankan), JPG, SVG, WebP (Maks. 2 MB)</p>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Masukkan URL Gambar Online */}
            <div className="space-y-1.5">
              <label className="font-bold text-slate-800 flex items-center space-x-1.5">
                <LinkIcon className="w-4 h-4 text-slate-600" />
                <span>2. Atau Masukkan Tautan / URL Logo Gambar Online</span>
              </label>
              <div className="flex space-x-2">
                <input
                  type="url"
                  placeholder="https://contoh.com/logo-coolpro.png"
                  value={form.logoUrl?.startsWith('data:') ? '' : form.logoUrl}
                  onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                  className="flex-1 bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500 text-xs"
                />
                <button
                  type="button"
                  onClick={() => handleApplyLogoUrl(form.logoUrl)}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs shadow-sm transition-all"
                >
                  Terapkan URL
                </button>
              </div>
            </div>

            {/* 3. Aksi Cepat Preset & Reset */}
            <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Preset:</span>
                <button
                  type="button"
                  onClick={() => handleApplyLogoUrl(COOLPRO_PRESET_LOGO)}
                  className="px-3 py-1.5 bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 rounded-xl font-bold text-[11px] transition-all flex items-center space-x-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-cyan-600" />
                  <span>Gunakan Logo Preset Coolpro AC</span>
                </button>
              </div>

              {form.logoUrl && (
                <button
                  type="button"
                  onClick={() => handleApplyLogoUrl('')}
                  className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl font-bold text-[11px] transition-all flex items-center space-x-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Hapus Logo (Gunakan Ikon)</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* REKENING BANK PERUSAHAAN (BISA LEBIH DARI 1 REKENING - INVOICE) */}
      {/* ============================================================== */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 gap-3">
          <div className="flex items-center space-x-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center shrink-0 shadow-xs">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-bold text-slate-900 text-sm">Rekening Bank Perusahaan (Ditampilkan di Invoice)</h3>
                <span className="text-[10px] font-bold bg-cyan-100 text-cyan-800 px-2 py-0.5 rounded-full border border-cyan-200">
                  {bankAccounts.length} Rekening Aktif
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Kelola satu atau beberapa nomor rekening bank resmi perusahaan. Seluruh rekening ini otomatis dicantumkan di lembar Invoice Fisik A5 Landscape.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={openAddBankModal}
            className="px-3.5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl font-bold text-xs shadow-sm flex items-center space-x-1.5 transition-all self-start sm:self-auto cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Rekening Baru</span>
          </button>
        </div>

        {/* Daftar Kartu Rekening Bank */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
          {bankAccounts.map((acc, idx) => (
            <div
              key={acc.id || idx}
              className={`p-4 rounded-xl border transition-all ${
                acc.isPrimary
                  ? 'bg-cyan-50/70 border-cyan-300 shadow-xs ring-1 ring-cyan-200'
                  : 'bg-slate-50 border-slate-200 hover:bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <span className={`px-2.5 py-1 rounded-lg font-black text-xs uppercase tracking-wider ${
                    acc.bankName === 'BCA' ? 'bg-blue-600 text-white' :
                    acc.bankName === 'Mandiri' ? 'bg-amber-600 text-white' :
                    acc.bankName === 'BNI' ? 'bg-orange-600 text-white' :
                    acc.bankName === 'BRI' ? 'bg-blue-700 text-white' :
                    acc.bankName === 'BSI' ? 'bg-emerald-600 text-white' :
                    'bg-slate-800 text-white'
                  }`}>
                    {acc.bankName}
                  </span>
                  {acc.isPrimary && (
                    <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200 flex items-center space-x-1">
                      <Star className="w-3 h-3 fill-emerald-600 text-emerald-600" />
                      <span>Rekening Utama</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center space-x-1">
                  {!acc.isPrimary && (
                    <button
                      type="button"
                      onClick={() => handleSetPrimaryBank(acc.id)}
                      className="p-1.5 text-slate-400 hover:text-amber-500 hover:bg-amber-50 rounded-lg text-xs transition-colors cursor-pointer"
                      title="Jadikan Rekening Utama"
                    >
                      <Star className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditBankModal(acc)}
                    className="p-1.5 text-slate-400 hover:text-cyan-600 hover:bg-cyan-50 rounded-lg text-xs transition-colors cursor-pointer"
                    title="Edit Rekening Ini"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  {bankAccounts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteBank(acc.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg text-xs transition-colors cursor-pointer"
                      title="Hapus Rekening Ini"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-2.5 space-y-0.5">
                <div className="font-mono text-base font-black text-slate-900 tracking-wider">
                  {acc.accountNumber}
                </div>
                <div className="text-xs font-semibold text-slate-700">
                  a.n <span className="font-bold text-slate-900">{acc.accountHolder}</span>
                </div>
                {acc.notes && (
                  <div className="text-[10px] text-slate-500 italic pt-0.5">
                    {acc.notes}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Live Simulation Box di Invoice */}
        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
            <span className="flex items-center space-x-1.5">
              <FileText className="w-3.5 h-3.5 text-cyan-600" />
              <span>Simulasi Tampilan Rekening di Lembar Invoice Fisik A5 Landscape:</span>
            </span>
            <span className="text-[10px] text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-bold">
              Sinkron Otomatis
            </span>
          </div>
          <div className="p-3 bg-white rounded-lg border border-slate-300 text-[9px] text-slate-700 shadow-inner">
            <div className="flex justify-between items-center text-[8px] font-bold uppercase text-slate-500 border-b border-slate-200 pb-1 mb-2">
              <span>Rekening Pembayaran Transfer Resmi {form.name || companySettings?.name || 'Coolpro AC'} ({bankAccounts.length} Bank):</span>
              <span className="text-cyan-800 font-mono text-[7.5px] truncate max-w-[200px]">
                {bankAccounts.map(b => b.bankName).join(' / ')}
              </span>
            </div>
            <div className={`grid ${bankAccounts.length > 2 ? 'grid-cols-3' : 'grid-cols-2'} gap-2 text-[8px]`}>
              {bankAccounts.map((b, i) => (
                <div key={b.id || i} className="bg-slate-50 p-1.5 rounded border border-slate-200">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 font-bold">Bank {b.bankName}</span>
                    {b.isPrimary && <span className="text-[6.5px] bg-emerald-100 text-emerald-800 font-bold px-1 rounded">Utama</span>}
                  </div>
                  <b className="font-mono text-slate-900 block text-[9px] tracking-tight">{b.accountNumber}</b>
                  <div className="text-[7.5px] text-slate-500 truncate" title={`a.n ${b.accountHolder}`}>
                    a.n {b.accountHolder}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* KARTU JAMINAN PENYIMPANAN PERMANEN & CADANGAN DATABASE */}
      <div className="bg-gradient-to-br from-emerald-950 via-slate-900 to-slate-900 text-white rounded-3xl p-6 shadow-xl border border-emerald-600/40 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-emerald-800/60">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h3 className="font-black text-white text-base">Penyimpanan Permanen & Cadangan Data (Anti-Hilang)</h3>
              <p className="text-xs text-emerald-300">
                Data otomatis tersimpan ke penyimpanan lokal (localStorage) browser & siap dicadangkan.
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <span className="text-[11px] font-extrabold bg-emerald-500 text-slate-950 px-3 py-1 rounded-full flex items-center space-x-1.5 shadow-sm">
              <span className="w-2 h-2 rounded-full bg-slate-950 animate-ping"></span>
              <span>Otomatis Tersimpan Aktif</span>
            </span>
          </div>
        </div>

        <div className="bg-slate-800/80 rounded-2xl p-4 border border-slate-700/60 text-xs space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-slate-200 leading-relaxed font-medium">
              <b className="text-emerald-400">Jaminan Keamanan:</b> Semua data pelanggan, spesifikasi unit AC, riwayat Work Order, tagihan invoice, dan pengaturan tersimpan secara permanen di browser ini dan <b>TIDAK AKAN HILANG</b> saat browser ditutup, tab di-refresh, atau laptop dimatikan.
            </p>
            <div className="shrink-0 text-[11px] text-slate-400 font-mono bg-slate-900/80 px-2.5 py-1 rounded-lg border border-slate-700">
              Sinkronisasi: <span className="text-emerald-300 font-bold">{lastSavedTime || 'Tersimpan'}</span>
            </div>
          </div>
        </div>

        {/* 3 Tombol Aksi Kontrol Data */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          {/* 1. Kunci & Simpan Sekarang */}
          <button
            type="button"
            onClick={handleForceSaveDatabase}
            className="px-4 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-2xl text-xs font-black shadow-lg flex items-center justify-center space-x-2 transition-all cursor-pointer"
            title="Paksa simpan seluruh data ke localStorage sekarang"
          >
            <Save className="w-4 h-4 text-slate-950" />
            <span>Kunci & Simpan Data Sekarang</span>
          </button>

          {/* 2. Download File Cadangan (JSON) */}
          <button
            type="button"
            onClick={handleExportDatabase}
            className="px-4 py-3 bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 rounded-2xl text-xs font-bold shadow-sm flex items-center justify-center space-x-2 transition-all cursor-pointer"
            title="Download seluruh database ke file JSON di komputer/HP"
          >
            <Download className="w-4 h-4 text-cyan-400" />
            <span>Download Backup (File JSON)</span>
          </button>

          {/* 3. Pulihkan dari Backup File (JSON) */}
          <label className="px-4 py-3 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-600 rounded-2xl text-xs font-bold shadow-sm flex items-center justify-center space-x-2 transition-all cursor-pointer">
            <Upload className="w-4 h-4 text-amber-400" />
            <span>Pulihkan dari File Backup</span>
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  handleImportDatabase(file);
                  e.target.value = '';
                }
              }}
            />
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Company Profile Settings Form */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex items-center space-x-2 pb-3 border-b border-slate-200">
            <Briefcase className="w-4 h-4 text-cyan-600" />
            <h3 className="font-bold text-slate-900 text-sm">Profil & Identitas Perusahaan</h3>
          </div>

          <form onSubmit={handleSaveCompany} className="space-y-3 text-xs">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Nama Perusahaan / Usaha *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nomor Telepon Kantor *</label>
                <input
                  type="text"
                  required
                  value={form.phone}
                  onChange={e => setForm({ ...form, phone: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nomor WhatsApp CS</label>
                <input
                  type="text"
                  value={form.whatsapp}
                  onChange={e => setForm({ ...form, whatsapp: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Email Resmi</label>
              <input
                type="email"
                value={form.email}
                onChange={e => setForm({ ...form, email: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Alamat Kantor / Workshop</label>
              <textarea
                rows={2}
                value={form.address}
                onChange={e => setForm({ ...form, address: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
              ></textarea>
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Kota / Wilayah Operasional</label>
              <input
                type="text"
                value={form.city}
                onChange={e => setForm({ ...form, city: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                className="w-full bg-cyan-600 hover:bg-cyan-700 text-white font-bold py-2.5 rounded-xl shadow-md transition-all flex items-center justify-center space-x-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Perubahan Profil</span>
              </button>
            </div>
          </form>
        </div>

        {/* Database & Demo Management Actions */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4 flex flex-col justify-between">
          <div className="space-y-3.5">
            <div className="flex items-center space-x-2 pb-3 border-b border-slate-200">
              <Database className="w-4 h-4 text-cyan-600" />
              <h3 className="font-bold text-slate-900 text-sm">Zona Kontrol Pemeliharaan Data (Manager)</h3>
            </div>

            {/* Action 1: Reset Demo */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 text-xs flex items-center space-x-1.5">
                  <RotateCcw className="w-3.5 h-3.5 text-cyan-600" />
                  <span>Reset ke Data Demo Bawaan</span>
                </span>
                <span className="text-[10px] font-bold bg-cyan-100 text-cyan-800 px-2 py-0.5 rounded">Rekomendasi</span>
              </div>
              <p className="text-[11px] text-slate-500">
                Memulihkan seluruh data aplikasi (Pelanggan SCBD/Pluit, Unit AC, Teknisi, Work Orders sampel, Invoices, dan template) ke setelan awal demo.
              </p>
              <button
                type="button"
                onClick={() => setConfirmModal({
                  isOpen: true,
                  type: 'reset',
                  title: 'Konfirmasi Reset ke Data Demo',
                  description: 'Apakah Anda yakin ingin memulihkan seluruh data aplikasi (CRM Pelanggan, Unit AC, Work Orders, Teknisi & Karyawan, Suku Cadang, Invoices, Template WA, dan Pengaturan) kembali ke data awal demo? Semua data yang telah Anda ubah akan kembali ke setelan sampel awal.',
                  actionText: 'Ya, Reset Data Demo',
                  isDanger: false
                })}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold py-2.5 rounded-xl text-xs shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Data Demo Sekarang</span>
              </button>
            </div>

            {/* Action 2: Clear Transactions Only */}
            <div className="bg-amber-50/60 p-4 rounded-xl border border-amber-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-900 text-xs flex items-center space-x-1.5">
                  <RefreshCw className="w-3.5 h-3.5 text-amber-600" />
                  <span>Kosongkan Riwayat Transaksi Saja</span>
                </span>
                <span className="text-[10px] font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded">WO & Invoice</span>
              </div>
              <p className="text-[11px] text-amber-800/80">
                Menghapus semua riwayat Work Orders dan tagihan Invoice, namun tetap menyimpan daftar kontak Pelanggan dan Unit AC Anda.
              </p>
              <button
                type="button"
                onClick={() => setConfirmModal({
                  isOpen: true,
                  type: 'clear_transactions',
                  title: 'Konfirmasi Kosongkan Riwayat Transaksi',
                  description: 'Tindakan ini akan mengosongkan riwayat Work Orders dan tagihan Invoice, namun tetap mempertahankan master data Pelanggan, Unit AC, Teknisi, dan Stok Sparepart.',
                  actionText: 'Ya, Kosongkan Transaksi',
                  isDanger: true
                })}
                className="w-full bg-amber-600 hover:bg-amber-700 text-white font-bold py-2.5 rounded-xl text-xs shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Kosongkan WO & Invoice</span>
              </button>
            </div>

            {/* Action 3: Clear All */}
            <div className="bg-rose-50/70 p-4 rounded-xl border border-rose-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-rose-900 text-xs flex items-center space-x-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                  <span>Bersihkan Semua Data Operasional</span>
                </span>
                <span className="text-[10px] font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded">Zona Bahaya</span>
              </div>
              <p className="text-[11px] text-rose-700">
                Menghapus seluruh kontak pelanggan, unit AC, work order, dan invoice untuk membersihkan sistem secara total.
              </p>
              <button
                type="button"
                onClick={() => setConfirmModal({
                  isOpen: true,
                  type: 'clear_all',
                  title: 'Konfirmasi Bersihkan Semua Data Operasional',
                  description: 'PERINGATAN: Tindakan ini akan mengosongkan seluruh data operasional (semua Pelanggan, Unit AC terdaftar, Work Orders, dan Invoices). Tindakan ini bersifat permanen.',
                  actionText: 'Ya, Bersihkan Semua Data',
                  isDanger: true
                })}
                className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold py-2.5 rounded-xl text-xs shadow-md transition-all flex items-center justify-center space-x-2 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Bersihkan Semua Data</span>
              </button>
            </div>
          </div>

          <p className="text-[10px] text-slate-400 italic text-center pt-2">
            * Seluruh perubahan data akan langsung disinkronkan ke penyimpanan lokal (localStorage) browser.
          </p>
        </div>
      </div>

      {/* IN-APP CONFIRMATION MODAL (No window.confirm, 100% works in iFrame) */}
      {confirmModal.isOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex justify-between items-start pb-2 border-b border-slate-100">
              <div className="flex items-center space-x-2.5">
                <div className={`p-2 rounded-xl ${confirmModal.isDanger ? 'bg-rose-100 text-rose-600' : 'bg-cyan-100 text-cyan-700'}`}>
                  {confirmModal.isDanger ? <AlertTriangle className="w-5 h-5" /> : <RotateCcw className="w-5 h-5" />}
                </div>
                <h3 className="font-black text-slate-900 text-base">{confirmModal.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmModal({ ...confirmModal, isOpen: false })}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed font-medium">
              {confirmModal.description}
            </p>

            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 text-[11px] text-slate-500 space-y-1">
              <p className="font-bold text-slate-700">Ringkasan Efek Tindakan:</p>
              <ul className="list-disc list-inside space-y-0.5">
                {confirmModal.type === 'reset' && (
                  <>
                    <li>Memulihkan {INITIAL_CUSTOMERS.length} pelanggan demo Coolpro AC</li>
                    <li>Memulihkan {INITIAL_UNITS.length} unit AC demo terdaftar</li>
                    <li>Memulihkan {INITIAL_WORK_ORDERS.length} work orders demo</li>
                    <li>Memulihkan {INITIAL_INVOICES.length} invoices demo</li>
                    <li>Memulihkan {INITIAL_TECHNICIANS.length} staf & teknisi default</li>
                  </>
                )}
                {confirmModal.type === 'clear_all' && (
                  <>
                    <li>Total Pelanggan: menjadi 0</li>
                    <li>Total Unit AC: menjadi 0</li>
                    <li>Total Work Orders: menjadi 0</li>
                    <li>Total Invoices: menjadi 0</li>
                  </>
                )}
                {confirmModal.type === 'clear_transactions' && (
                  <>
                    <li>Total Work Orders: menjadi 0</li>
                    <li>Total Invoices: menjadi 0</li>
                    <li>Data CRM Pelanggan & Unit AC tetap tersimpan</li>
                  </>
                )}
              </ul>
            </div>

            <div className="pt-2 flex justify-end space-x-2.5">
              <button
                type="button"
                onClick={() => setConfirmModal({ ...confirmModal, isOpen: false })}
                className="px-4 py-2.5 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-100 transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmAction}
                className={`px-5 py-2.5 rounded-xl font-bold text-xs text-white shadow-md transition-all flex items-center space-x-1.5 ${
                  confirmModal.isDanger
                    ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-600/30'
                    : 'bg-cyan-600 hover:bg-cyan-700 shadow-cyan-600/30'
                }`}
              >
                {confirmModal.isDanger ? <Trash2 className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                <span>{confirmModal.actionText}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH / EDIT REKENING BANK PERUSAHAAN */}
      {showBankModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-lg bg-cyan-100 text-cyan-700 flex items-center justify-center">
                  <CreditCard className="w-4 h-4" />
                </div>
                <h3 className="font-black text-slate-900 text-base">
                  {editingBankId ? 'Edit Rekening Bank Perusahaan' : 'Tambah Rekening Bank Perusahaan'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowBankModal(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer p-1"
              >
                <XCircle className="w-6 h-6" />
              </button>
            </div>

            <form onSubmit={handleSaveBank} className="space-y-3.5 text-xs">
              {/* Pilihan Bank Preset */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">Pilih Bank *</label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {['BCA', 'Mandiri', 'BNI', 'BRI', 'BSI', 'Bank DKI', 'CIMB Niaga', 'Lainnya'].map(bn => (
                    <button
                      key={bn}
                      type="button"
                      onClick={() => setBankForm({ ...bankForm, bankName: bn })}
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        bankForm.bankName === bn
                          ? 'bg-cyan-600 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      {bn}
                    </button>
                  ))}
                </div>
                {bankForm.bankName === 'Lainnya' && (
                  <input
                    type="text"
                    required
                    placeholder="Masukkan nama bank lain..."
                    value={bankForm.customBankName}
                    onChange={e => setBankForm({ ...bankForm, customBankName: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                  />
                )}
              </div>

              {/* Nomor Rekening */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nomor Rekening Bank *</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: 5410-8899-23"
                  value={bankForm.accountNumber}
                  onChange={e => setBankForm({ ...bankForm, accountNumber: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-mono font-bold text-slate-900 focus:outline-none focus:border-cyan-500"
                />
              </div>

              {/* Atas Nama */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">Nama Pemilik Rekening (Atas Nama) *</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: PT Coolpro Solusi Servisindo"
                  value={bankForm.accountHolder}
                  onChange={e => setBankForm({ ...bankForm, accountHolder: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                />
              </div>

              {/* Keterangan / Catatan */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">Keterangan / Cabang (Opsional)</label>
                <input
                  type="text"
                  placeholder="Contoh: Rekening Operasional & Servis"
                  value={bankForm.notes}
                  onChange={e => setBankForm({ ...bankForm, notes: e.target.value })}
                  className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500"
                />
              </div>

              {/* Checkbox Rekening Utama */}
              <div className="flex items-center space-x-2 pt-1 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                <input
                  type="checkbox"
                  id="isPrimaryBank"
                  checked={bankForm.isPrimary}
                  onChange={e => setBankForm({ ...bankForm, isPrimary: e.target.checked })}
                  className="w-4 h-4 text-cyan-600 rounded border-slate-300 focus:ring-cyan-500 cursor-pointer"
                />
                <label htmlFor="isPrimaryBank" className="font-bold text-slate-700 cursor-pointer text-xs">
                  Jadikan Rekening Utama Perusahaan (Prioritas Utama di Invoice)
                </label>
              </div>

              <div className="pt-2 flex justify-end space-x-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowBankModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs hover:bg-slate-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white rounded-xl font-bold text-xs shadow-md cursor-pointer"
                >
                  Simpan Rekening
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 16. TECH MOBILE VIEW (Strict 4-Step Workflow for Washing Specialists)
// ==========================================
function TechMobileView({ currentUser, technicians, workOrders, setWorkOrders, inventory, customers, units, setUnits, serviceTypes, selectedTechMobile, setSelectedTechMobile, showToast, todayStr, systemDateInfo, companySettings, invoices, setInvoices, saveWorkOrdersToCloud }: any) {

  const userRole = getNormalizedRoleFromUser(currentUser).role;
  const isFieldUser = userRole === 'Teknisi' || userRole === 'Helper';
  const isHelper = userRole === 'Helper';
  const canMonitorTechnicians = userRole === 'Manager' || userRole === 'Admin';
  const activeTechId = isFieldUser ? currentUser?.id : selectedTechMobile;
  const activeTech = technicians.find((t: any) => t.id === activeTechId) || (isFieldUser ? null : technicians[0]);
  const assignedJobs = workOrders.filter((w: any) => w.technicianId === activeTech?.id).sort(compareWorkOrderSchedule);
  
  const currentToday = todayStr || '2026-10-25';
  const [selectedDateStr, setSelectedDateStr] = useState(currentToday);
  const [viewMode, setViewMode] = useState('today'); // 'today' | 'weekly_grid' | 'weekly_history'
  const [weekOffset, setWeekOffset] = useState(0); // 0 = Minggu Ini, -1 = Minggu Lalu, 1 = Minggu Depan
  const [gridFilterStatus, setGridFilterStatus] = useState('all'); // 'all' | 'pending' | 'completed'
  const [historyFilterStatus, setHistoryFilterStatus] = useState('all'); // 'all' | 'with_photos' | 'top_rated'
  const [zoomPhoto, setZoomPhoto] = useState<any>(null); // { url, title }
  const [showWeeklyPrintModal, setShowWeeklyPrintModal] = useState(false);
  const [spkWo, setSpkWo] = useState<any>(null);

  useEffect(() => {
    if (todayStr) {
      setSelectedDateStr(todayStr);
    }
  }, [todayStr]);

  const [showReportModal, setShowReportModal] = useState(false);
  const [activeWoForReport, setActiveWoForReport] = useState<any>(null);
  const [showStartWorkPhotoModal, setShowStartWorkPhotoModal] = useState(false);
  const [showStartWithoutPhotoConfirm, setShowStartWithoutPhotoConfirm] = useState(false);
  const [activeWoForStart, setActiveWoForStart] = useState<any>(null);
  const [startBeforePhoto, setStartBeforePhoto] = useState('');
  const [compressingStartPhoto, setCompressingStartPhoto] = useState(false);
  const startCameraInputRef = useRef<HTMLInputElement>(null);
  const startGalleryInputRef = useRef<HTMLInputElement>(null);
  const [compressingPhoto, setCompressingPhoto] = useState<string | null>(null);
  const beforeCameraInputRef = useRef<HTMLInputElement>(null);
  const beforeGalleryInputRef = useRef<HTMLInputElement>(null);
  const afterCameraInputRef = useRef<HTMLInputElement>(null);
  const afterGalleryInputRef = useRef<HTMLInputElement>(null);
  const [reportForm, setReportForm] = useState({
    diagnosis: '',
    action: '',
    techNotes: '',
    beforePhoto: 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=400&q=80',
    afterPhoto: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80'
  });

  const handleReportPhotoSelect = async (
    event: React.ChangeEvent<HTMLInputElement>,
    field: 'beforePhoto' | 'afterPhoto'
  ) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    setCompressingPhoto(field);
    try {
      const dataUrl = await compressPhotoToDataUrl(file);
      setReportForm(current => ({ ...current, [field]: dataUrl }));
      showToast(`Foto ${field === 'beforePhoto' ? 'sebelum' : 'sesudah'} siap digunakan.`);
    } catch (error) {
      console.error('Gagal memproses foto laporan:', error);
      showToast(error instanceof Error ? error.message : 'Foto gagal dikompres.', 'error');
    } finally {
      input.value = '';
      setCompressingPhoto(null);
    }
  };

  const handleStartBeforePhotoSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    setCompressingStartPhoto(true);
    try {
      const dataUrl = await compressPhotoToDataUrl(file);
      setStartBeforePhoto(dataUrl);
      showToast('Foto Before siap. Konfirmasi untuk mulai pekerjaan.');
    } catch (error) {
      console.error('Gagal memproses foto Before:', error);
      showToast(error instanceof Error ? error.message : 'Foto Before gagal dikompres.', 'error');
    } finally {
      input.value = '';
      setCompressingStartPhoto(false);
    }
  };

  const [showOnSiteRequestModal, setShowOnSiteRequestModal] = useState(false);
  const [onSiteRequestText, setOnSiteRequestText] = useState('Pengecekan unit AC & Jadwalkan Teknisi Servis');
  const [additionalServiceType, setAdditionalServiceType] = useState('Pengecekan Unit AC');

  const isWashingSpecialist = activeTech?.roleType?.includes('Cuci') || activeTech?.specialty === 'cuci';

  const getSpkDetails = (wo: any) => {
    const customer = customers.find((item: any) => item.id === wo.customerId);
    const unitIds = [...new Set([wo.unitId, ...(wo.units || []).map((item: any) => item.unitId)].filter(Boolean))];
    const spkUnits = unitIds.map((id: string) => units.find((item: any) => item.id === id)).filter(Boolean);
    const technician = technicians.find((item: any) => item.id === wo.technicianId) || activeTech;
    const serviceNames = Array.isArray(wo.jobTypes) ? wo.jobTypes.join(', ') : (wo.jobType || '-');
    const unitDetails = spkUnits.length
      ? spkUnits.map((unit: any) => `${unit.brand || '-'} ${unit.model || ''} (${unit.pk || '-'})${unit.location ? `, lokasi ${unit.location}` : ''}`).join('; ')
      : '-';

    return { customer, technician, serviceNames, unitDetails };
  };

  const handleSendSpkWhatsApp = (wo: any) => {
    const { customer, technician, serviceNames, unitDetails } = getSpkDetails(wo);
    const rawPhone = customer?.whatsapp || customer?.phone || '';
    const digits = String(rawPhone).replace(/\D/g, '');
    const phone = digits.startsWith('0') ? `62${digits.slice(1)}` : digits.startsWith('62') ? digits : digits.startsWith('8') ? `62${digits}` : digits;
    if (!phone) {
      showToast('Nomor WhatsApp pelanggan belum tersedia.', 'error');
      return;
    }

    const message = [
      '*SURAT PERINTAH KERJA (SPK) - COOLPRO AC JAKARTA*',
      `Nomor WO: ${wo.id || '-'}`,
      `Nama pelanggan: ${customer?.name || '-'}`,
      `Alamat: ${[customer?.address, customer?.district, customer?.city].filter(Boolean).join(', ') || '-'}`,
      `Nomor HP: ${customer?.whatsapp || customer?.phone || '-'}`,
      `Jenis layanan: ${serviceNames}`,
      `Unit: ${unitDetails}`,
      `Jadwal: ${wo.scheduleDate || '-'} | ${wo.startTime || '-'} - ${wo.endTime || '-'} WIB`,
      `Status: ${wo.status || '-'}`,
      `Catatan awal: ${wo.complaint || wo.adminNotes || wo.notes || '-'}`,
      `Nama teknisi: ${technician?.name || '-'}`
    ].join('\n');

    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  };

  const renderSpkActions = (wo: any) => (
    <div className="flex flex-wrap gap-2">
      <button type="button" onClick={() => setSpkWo(wo)} className="px-3 py-2 rounded-xl border border-cyan-200 bg-cyan-50 text-cyan-800 hover:bg-cyan-100 text-xs font-bold flex items-center space-x-1.5">
        <FileText className="w-3.5 h-3.5" />
        <span>Lihat SPK</span>
      </button>
      {!isHelper && (
        <button type="button" onClick={() => handleSendSpkWhatsApp(wo)} className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center space-x-1.5 shadow-sm">
          <MessageSquare className="w-3.5 h-3.5" />
          <span>Kirim SPK via WA</span>
        </button>
      )}
    </div>
  );

  const spkDetails = spkWo ? getSpkDetails(spkWo) : null;

  // Compute 7-day week (Senin to Minggu) for a given weekOffset
  const getWeekDays = (offset = 0) => {
    // Reference base date from system today
    const [y, m, d] = currentToday.split('-').map(Number);
    const baseDate = new Date(y, m - 1, d);
    const dayOfWeek = baseDate.getDay(); // 0 is Sunday
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(baseDate);
    monday.setDate(baseDate.getDate() + diffToMonday + (offset * 7));

    const dayNames = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
    const dayNamesShort = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
    const days = [];

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const dateStr = `${yyyy}-${mm}-${dd}`;

      const dayJobs = assignedJobs.filter((w: any) => w.scheduleDate === dateStr);
      const dayCompleted = dayJobs.filter((w: any) => w.status === 'Selesai');
      const dayPending = dayJobs.filter((w: any) => w.status !== 'Selesai');

      days.push({
        dateObj: d,
        dateStr,
        dayName: dayNames[i],
        dayShort: dayNamesShort[i],
        dayNum: d.getDate(),
        monthShort: d.toLocaleDateString('id-ID', { month: 'short' }),
        fullDateLabel: `${dayNames[i]}, ${d.getDate()} ${d.toLocaleDateString('id-ID', { month: 'short' })} ${yyyy}`,
        isToday: dateStr === currentToday,
        isSelected: dateStr === selectedDateStr,
        jobs: dayJobs,
        total: dayJobs.length,
        completed: dayCompleted.length,
        pending: dayPending.length
      });
    }

    const first = days[0];
    const last = days[6];
    const rangeLabel = `${first.dayNum} ${first.monthShort} - ${last.dayNum} ${last.monthShort} ${last.dateObj.getFullYear()}`;
    const relativeLabel = offset === 0 ? 'Minggu Ini' : offset === -1 ? 'Minggu Lalu' : offset === 1 ? 'Minggu Depan' : `${Math.abs(offset)} Minggu ${offset > 0 ? 'Mendatang' : 'Lalu'}`;

    return { days, rangeLabel, relativeLabel };
  };

  const weekData = getWeekDays(weekOffset);
  const weekDateStrs = weekData.days.map(d => d.dateStr);
  const weeklyAssignedJobs = assignedJobs.filter((w: any) => weekDateStrs.includes(w.scheduleDate));
  const weeklyCompletedJobs = weeklyAssignedJobs.filter((w: any) => w.status === 'Selesai');
  const weeklyPendingJobs = weeklyAssignedJobs.filter((w: any) => w.status !== 'Selesai');
  const weeklyTotalEarnings = weeklyCompletedJobs.reduce((sum: number, w: any) => sum + (w.totalCost || w.serviceFee || 0), 0);
  const weeklyUnitsCompleted = weeklyCompletedJobs.length;
  const weeklyRatedJobs = weeklyCompletedJobs.filter((w: any) => w.rating && w.rating > 0);
  const weeklyAvgRating = weeklyRatedJobs.length > 0 
    ? (weeklyRatedJobs.reduce((sum: number, w: any) => sum + w.rating, 0) / weeklyRatedJobs.length).toFixed(1)
    : '5.0';
  const weeklyCompletionRate = weeklyAssignedJobs.length > 0 
    ? Math.round((weeklyCompletedJobs.length / weeklyAssignedJobs.length) * 100) 
    : 0;

  // Selected Date Jobs (for focused day view)
  const selectedDateJobs = assignedJobs.filter((w: any) => w.scheduleDate === selectedDateStr);
  const pendingSelectedJobs = selectedDateJobs.filter((w: any) => w.status !== 'Selesai');
  const completedSelectedJobs = selectedDateJobs.filter((w: any) => w.status === 'Selesai');

  const handleNextStatus = (wo: any) => {
    if (wo.scheduleDate > currentToday) {
      showToast(`Pekerjaan ini terjadwal pada ${wo.scheduleDate}. Anda belum dapat mengonfirmasi atau memulai pekerjaan sebelum tanggal tersebut tiba!`, 'error');
      return;
    }

    let nextStatus = '';
    const current = wo.status;

    if (current === 'Terjadwal') nextStatus = 'Konfirmasi';
    else if (current === 'Konfirmasi') nextStatus = 'Dalam perjalanan';
    else if (current === 'Dalam perjalanan' || current === 'Disetujui Pelanggan') {
      setActiveWoForStart(wo);
      setStartBeforePhoto(wo.beforePhoto?.startsWith('data:image/jpeg;base64,') ? wo.beforePhoto : '');
      setShowStartWorkPhotoModal(true);
      return;
    }
    else if (current === 'Sedang dikerjakan') {
      setActiveWoForReport(wo);
      setReportForm({
        diagnosis: wo.diagnosis || 'Pengecekan di lokasi & pencucian rutin.',
        action: wo.action || 'Pencucian indoor & outdoor jet cleaner selesai.',
        techNotes: wo.techNotes || 'AC kembali bersih dan dingin.',
        beforePhoto: wo.beforePhoto || 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=400&q=80',
        afterPhoto: wo.afterPhoto || 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80'
      });
      setShowReportModal(true);
      return;
    }
    else return;

    setWorkOrders(workOrders.map(w => {
      if (w.id === wo.id) {
        return {
          ...w,
          status: nextStatus,
          statusHistory: [...(w.statusHistory || []), { status: nextStatus, time: new Date().toLocaleString() }]
        };
      }
      return w;
    }));
    showToast(`Status WO ${wo.id} diperbarui ke: ${nextStatus}`);
  };

  const saveStartWork = async (includeBeforePhoto: boolean) => {
    if (!activeWoForStart) return;
    const isPhotoFollowUp = activeWoForStart.status === 'Sedang dikerjakan';
    if (includeBeforePhoto && !startBeforePhoto.startsWith('data:image/jpeg;base64,')) return;
    const updatedWos = workOrders.map((wo: any) => {
      if (wo.id !== activeWoForStart.id) return wo;
      if (isPhotoFollowUp) return { ...wo, beforePhoto: startBeforePhoto };
      return {
        ...wo,
        ...(includeBeforePhoto ? { beforePhoto: startBeforePhoto } : {}),
        status: 'Sedang dikerjakan',
        statusHistory: [...(wo.statusHistory || []), { status: 'Sedang dikerjakan', time: new Date().toLocaleString() }]
      };
    });

    try {
      await saveWorkOrdersToCloud(updatedWos);
      setWorkOrders(updatedWos);
      setShowStartWithoutPhotoConfirm(false);
      setShowStartWorkPhotoModal(false);
      setActiveWoForStart(null);
      showToast(isPhotoFollowUp
        ? `Foto Before WO ${activeWoForStart.id} berhasil diunggah.`
        : includeBeforePhoto
          ? `Foto Before tersimpan. WO ${activeWoForStart.id} dimulai.`
          : `WO ${activeWoForStart.id} dimulai. Foto Before dapat diunggah nanti.`);
    } catch (error) {
      console.error('Gagal menyimpan perubahan WO ke Firebase:', error);
      const message = error instanceof Error ? error.message : String(error);
      showToast(`Perubahan WO gagal disimpan: ${message}`, 'error');
    }
  };

  const handleConfirmStartWork = async () => {
    if (!activeWoForStart) return;
    if (activeWoForStart.status !== 'Sedang dikerjakan' && !startBeforePhoto.startsWith('data:image/jpeg;base64,')) {
      setShowStartWithoutPhotoConfirm(true);
      return;
    }
    await saveStartWork(true);
  };

  const handleStartWorkWithoutPhoto = () => saveStartWork(false);

  const handleOpenBeforePhotoUpload = (wo: any) => {
    setActiveWoForStart(wo);
    setStartBeforePhoto('');
    setShowStartWorkPhotoModal(true);
  };

  const handleOpenOnSiteRequest = (wo) => {
    if (wo.scheduleDate > todayStr) {
      showToast(`Pekerjaan ini terjadwal pada ${wo.scheduleDate}. Belum dapat melakukan permintaan tindakan on-site sebelum hari H!`, 'error');
      return;
    }
    setActiveWoForReport(wo);
    setOnSiteRequestText(isWashingSpecialist ? 'Pengecekan unit AC & Jadwalkan Teknisi Servis' : 'Flushing & tambah oli Kompresor R32 & Isi Freon R32 Baru');
    setAdditionalServiceType(isWashingSpecialist ? 'Pengecekan Unit AC' : 'Perbaikan / Repair (On-Site Check)');
    setShowOnSiteRequestModal(true);
  };

  const handleSubmitOnSiteRequest = (e) => {
    e.preventDefault();
    if (!activeWoForReport) return;

    setWorkOrders(workOrders.map(w => {
      if (w.id === activeWoForReport.id) {
        return {
          ...w,
          status: 'Menunggu Persetujuan Pelanggan',
          onSiteRequestNotes: `${onSiteRequestText} [Tambahan Layanan: ${additionalServiceType}]`,
          onSiteRequestRead: false,
          adminApprovedForTech: false,
          statusHistory: [...(w.statusHistory || []), { status: 'Menunggu Persetujuan Pelanggan', time: new Date().toLocaleString() }]
        };
      }
      return w;
    }));

    setShowOnSiteRequestModal(false);
    showToast('Permintaan tindakan on-site & jenis layanan tambahan berhasil dikirim ke Admin!');
  };

  const handleSaveReportAndComplete = (e: any) => {
    e.preventDefault();
    if (!activeWoForReport) return;

    const updatedWoItem = {
      ...activeWoForReport,
      status: 'Selesai',
      diagnosis: reportForm.diagnosis,
      action: reportForm.action,
      techNotes: reportForm.techNotes,
      beforePhoto: reportForm.beforePhoto,
      afterPhoto: reportForm.afterPhoto,
      statusHistory: [...(activeWoForReport.statusHistory || []), { status: 'Selesai', time: new Date().toLocaleString() }]
    };

    const updatedWos = workOrders.map((w: any) => {
      if (w.id === activeWoForReport.id) {
        return updatedWoItem;
      }
      return w;
    });
    setWorkOrders(updatedWos);
    try {
    } catch (err) {}

    // Synchronize or create official invoice immediately!
    const effectiveInvs = syncInvoiceForCompletedWo(updatedWoItem, invoices, currentToday);
    if (setInvoices) {
      setInvoices(effectiveInvs);
    }
    try {
    } catch (err) {}

    // Synchronize and finalize unit status in customer's unit database
    if (setUnits && (activeWoForReport.unitId || activeWoForReport.units?.length > 0)) {
      setUnits((prevUnits: any[]) => {
        const updatedUnits = prevUnits.map((u: any) => {
          const isTarget = u.id === activeWoForReport.unitId || activeWoForReport.units?.some((item: any) => item.unitId === u.id);
          if (isTarget) {
            return {
              ...u,
              status: 'Aktif (Terpasang & Selesai Dikerjakan)',
              warrantyStatus: 'Aktif',
              installDate: activeWoForReport.scheduleDate || currentToday,
              notes: u.notes
                ? `${u.notes} | Selesai dikerjakan teknisi ${activeTech?.name || 'Coolpro'}`
                : `Pemasangan unit baru selesai dikerjakan teknisi ${activeTech?.name || 'Coolpro'}. Garansi aktif.`
            };
          }
          return u;
        });
        try {
        } catch (err) {}
        return updatedUnits;
      });
    }

    const invId = `INV-2026-${activeWoForReport.id.replace('WO-', '')}`;
    setShowReportModal(false);
    showToast(`Pekerjaan ${activeWoForReport.id} selesai! Invoice resmi ${invId} otomatis diterbitkan dan tersimpan.`);
  };

  const getNextActionLabel = (status) => {
    switch (status) {
      case 'Terjadwal': return '1. Konfirmasi';
      case 'Konfirmasi': return '2. Mulai Perjalanan';
      case 'Dalam perjalanan': return '3. Mulai Pengerjaan';
      case 'Disetujui Pelanggan': return '3. Mulai Pengerjaan';
      case 'Sedang dikerjakan': return '4. Selesai & Buat Laporan Akhir';
      default: return '4. Selesai & Buat Laporan Akhir';
    }
  };

  const getNextActionColor = (status) => {
    switch (status) {
      case 'Terjadwal': return 'bg-cyan-600 hover:bg-cyan-700 text-white';
      case 'Konfirmasi': return 'bg-blue-600 hover:bg-blue-700 text-white';
      case 'Dalam perjalanan': return 'bg-amber-600 hover:bg-amber-700 text-white';
      case 'Disetujui Pelanggan': return 'bg-amber-600 hover:bg-amber-700 text-white';
      case 'Sedang dikerjakan': return 'bg-emerald-600 hover:bg-emerald-700 text-white';
      default: return 'bg-emerald-600 hover:bg-emerald-700 text-white';
    }
  };

  return (
    <div className="space-y-5 max-w-2xl mx-auto pb-20">
      {/* 1. Header Profil Teknisi */}
      <div className="bg-slate-900 text-white p-5 rounded-2xl shadow-lg space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            {companySettings?.logoUrl && (
              <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 p-1 flex items-center justify-center shrink-0 shadow-inner">
                <img src={companySettings.logoUrl} alt="Logo" className="max-h-full max-w-full object-contain rounded" />
              </div>
            )}
            <div>
              <span className="text-xs text-cyan-400 font-bold uppercase tracking-wider flex items-center space-x-1">
                <span>Dashboard Teknisi Lapangan</span>
                <span className="bg-cyan-500/20 text-cyan-300 px-2 py-0.5 rounded-full text-[10px]">HP Mobile</span>
              </span>
              <h3 className="text-xl font-black">{activeTech?.name}</h3>
              <span className="inline-block mt-0.5 px-2.5 py-0.5 bg-cyan-500 text-slate-950 font-bold text-[10px] rounded-full">
                {activeTech?.roleType || activeTech?.specialty}
              </span>
            </div>
          </div>
          {canMonitorTechnicians && (
  <select
    value={selectedTechMobile}
    onChange={(e) => setSelectedTechMobile(e.target.value)}
    className="w-full sm:w-auto bg-slate-800 text-white text-xs px-3 py-2 rounded-xl border border-slate-700 font-semibold focus:outline-none focus:border-cyan-500 cursor-pointer"
  >
    {technicians.filter(t => t.roleType?.includes('Teknisi') || t.specialty === 'cuci' || t.specialty === 'repair').map(t => (
      <option key={t.id} value={t.id}>{t.name} ({t.roleType || t.specialty})</option>
    ))}
  </select>
)}
        </div>

        {/* MODE TABS (Hari Ini / Grid Perminggu / Riwayat Minggu Ini) */}
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-950/70 rounded-xl border border-slate-800 text-xs">
          <button
            onClick={() => setViewMode('today')}
            className={`py-2 px-2 rounded-lg font-bold flex flex-col items-center justify-center transition-all cursor-pointer ${
              viewMode === 'today'
                ? 'bg-cyan-500 text-slate-950 shadow-md'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <div className="flex items-center space-x-1">
              <Calendar className="w-3.5 h-3.5"/>
              <span>Tugas Harian</span>
            </div>
            <span className="text-[10px] opacity-80 mt-0.5">Focus Hari Ini</span>
          </button>

          <button
            onClick={() => setViewMode('weekly_grid')}
            className={`py-2 px-2 rounded-lg font-bold flex flex-col items-center justify-center transition-all cursor-pointer ${
              viewMode === 'weekly_grid'
                ? 'bg-cyan-500 text-slate-950 shadow-md'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <div className="flex items-center space-x-1">
              <Grid className="w-3.5 h-3.5"/>
              <span>Grid Perminggu</span>
            </div>
            <span className="text-[10px] opacity-80 mt-0.5">{weeklyAssignedJobs.length} Tugas</span>
          </button>

          <button
            onClick={() => setViewMode('weekly_history')}
            className={`py-2 px-2 rounded-lg font-bold flex flex-col items-center justify-center transition-all cursor-pointer ${
              viewMode === 'weekly_history'
                ? 'bg-emerald-500 text-slate-950 shadow-md'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            <div className="flex items-center space-x-1">
              <TrendingUp className="w-3.5 h-3.5"/>
              <span>Riwayat Minggu</span>
            </div>
            <span className="text-[10px] opacity-80 mt-0.5">{weeklyCompletedJobs.length} Selesai</span>
          </button>
        </div>

        {/* Quick Weekly KPI Bar */}
        <div className="grid grid-cols-3 gap-2 pt-1 border-t border-slate-800 text-center">
          <div className="bg-slate-800/80 p-2 rounded-xl">
            <p className="text-[10px] text-slate-400 uppercase font-bold">Minggu Ini</p>
            <p className="text-lg font-black text-cyan-400">{weeklyAssignedJobs.length} Tugas</p>
          </div>
          <div className="bg-slate-800/80 p-2 rounded-xl">
            <p className="text-[10px] text-slate-400 uppercase font-bold">Selesai</p>
            <p className="text-lg font-black text-emerald-400">{weeklyCompletedJobs.length} WO</p>
          </div>
          <div className="bg-slate-800/80 p-2 rounded-xl">
            <p className="text-[10px] text-slate-400 uppercase font-bold">Rating Teknisi</p>
            <p className="text-lg font-black text-amber-400 flex items-center justify-center space-x-0.5">
              <span>{weeklyAvgRating}</span>
              <Star className="w-3.5 h-3.5 fill-amber-400"/>
            </p>
          </div>
        </div>
      </div>

      {/* 2. KONTROL TANGGAL & PILIHAN RIWAYAT MINGGU INI */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        {/* Navigasi Minggu & Label Range */}
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <button
            onClick={() => setWeekOffset(prev => prev - 1)}
            className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs flex items-center space-x-1 transition-all cursor-pointer"
            title="Lihat Minggu Sebelumnya"
          >
            <ChevronLeft className="w-4 h-4"/>
            <span className="hidden sm:inline">Minggu Lalu</span>
          </button>

          <div className="text-center">
            <div className="flex items-center justify-center space-x-1.5">
              <CalendarDays className="w-4 h-4 text-cyan-600"/>
              <span className="font-black text-slate-900 text-sm">{weekData.rangeLabel}</span>
            </div>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-block mt-0.5 ${weekOffset === 0 ? 'bg-cyan-100 text-cyan-800' : 'bg-slate-100 text-slate-600'}`}>
              {weekData.relativeLabel}
            </span>
          </div>

          <div className="flex items-center space-x-1">
            {weekOffset !== 0 && (
              <button
                onClick={() => { setWeekOffset(0); setSelectedDateStr(todayStr); }}
                className="px-2 py-1 bg-cyan-50 text-cyan-700 hover:bg-cyan-100 rounded-lg font-bold text-[10px] transition-all cursor-pointer"
                title="Kembali ke Minggu Ini"
              >
                Minggu Ini
              </button>
            )}
            <button
              onClick={() => setWeekOffset(prev => prev + 1)}
              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-xs flex items-center space-x-1 transition-all cursor-pointer"
              title="Lihat Minggu Berikutnya"
            >
              <span className="hidden sm:inline">Minggu Depan</span>
              <ChevronRight className="w-4 h-4"/>
            </button>
          </div>
        </div>

        {/* 7-DAY STRIP (Senin - Minggu) */}
        <div className="grid grid-cols-7 gap-1">
          {weekData.days.map((item, idx) => (
            <button
              key={idx}
              onClick={() => {
                setSelectedDateStr(item.dateStr);
                if (viewMode === 'weekly_history') setViewMode('today');
              }}
              className={`p-2 rounded-xl text-center border transition-all cursor-pointer relative ${
                item.isSelected && viewMode === 'today'
                  ? 'bg-cyan-600 text-white border-cyan-600 shadow-md ring-2 ring-cyan-400/40'
                  : item.isToday
                    ? 'bg-cyan-50/80 border-cyan-400 text-slate-900 hover:bg-cyan-100/50'
                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-slate-700'
              }`}
            >
              {item.isToday && (
                <span className={`absolute -top-1 left-1/2 -translate-x-1/2 text-[8px] font-black uppercase px-1 rounded-full ${
                  item.isSelected && viewMode === 'today' ? 'bg-amber-400 text-slate-950' : 'bg-cyan-500 text-slate-950'
                }`}>
                  Hari Ini
                </span>
              )}
              <p className={`text-[10px] uppercase font-bold ${
                item.isSelected && viewMode === 'today' ? 'text-cyan-100' : 'text-slate-500'
              }`}>
                {item.dayShort}
              </p>
              <p className={`text-sm font-black my-0.5 ${
                item.isSelected && viewMode === 'today' ? 'text-white' : item.isToday ? 'text-cyan-700 font-extrabold' : 'text-slate-800'
              }`}>
                {item.dayNum}
              </p>
              <div className="mt-0.5 flex flex-col items-center">
                <span className={`text-[9px] px-1 py-0.2 rounded-full font-bold ${
                  item.isSelected && viewMode === 'today'
                    ? 'bg-cyan-800 text-white'
                    : item.total > 0
                      ? (item.completed === item.total ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800')
                      : 'bg-slate-200 text-slate-500'
                }`}>
                  {item.total > 0 ? `${item.completed}/${item.total}` : '0'}
                </span>
              </div>
            </button>
          ))}
        </div>

        {/* Pilihan Cepat: BUKA RIWAYAT MINGGU INI & GRID */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <button
            onClick={() => {
              setViewMode('weekly_history');
            }}
            className={`flex-1 px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center space-x-1.5 transition-all cursor-pointer shadow-sm ${
              viewMode === 'weekly_history'
                ? 'bg-emerald-600 text-white ring-2 ring-emerald-400/40'
                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200'
            }`}
          >
            <TrendingUp className="w-4 h-4"/>
            <span>Pilihan: Buka Riwayat Minggu Ini ({weeklyCompletedJobs.length} Selesai)</span>
          </button>

          <button
            onClick={() => {
              setViewMode('weekly_grid');
            }}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer shadow-sm ${
              viewMode === 'weekly_grid'
                ? 'bg-cyan-600 text-white ring-2 ring-cyan-400/40'
                : 'bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200'
            }`}
          >
            <Grid className="w-4 h-4"/>
            <span>Grid Perminggu</span>
          </button>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 3. TAMPILAN VIEW: A. GRID PERMINGGU                            */}
      {/* ============================================================== */}
      {viewMode === 'weekly_grid' && (
        <div className="space-y-4">
          <div className="bg-gradient-to-r from-cyan-900 to-slate-900 text-white p-4 rounded-2xl shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center space-x-2">
                <Grid className="w-5 h-5 text-cyan-400"/>
                <h4 className="font-bold text-base text-white">Daftar Tugas Terbaru (Grid Perminggu)</h4>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Sebaran jadwal & pengerjaan 7 hari ({weekData.rangeLabel})
              </p>
            </div>

            {/* Filter Status Grid */}
            <div className="flex items-center space-x-1 bg-slate-800/90 p-1 rounded-xl border border-slate-700 text-xs self-start sm:self-auto">
              {[
                { id: 'all', label: `Semua (${weeklyAssignedJobs.length})` },
                { id: 'pending', label: `Aktif (${weeklyPendingJobs.length})` },
                { id: 'completed', label: `Selesai (${weeklyCompletedJobs.length})` }
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setGridFilterStatus(f.id)}
                  className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                    gridFilterStatus === f.id
                      ? 'bg-cyan-500 text-slate-950 shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* GRID TAMPILAN 7 HARI MINGGUAN */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {weekData.days.map((dayItem) => {
              const dayFilteredJobs = dayItem.jobs.filter(wo => {
                if (gridFilterStatus === 'completed') return wo.status === 'Selesai';
                if (gridFilterStatus === 'pending') return wo.status !== 'Selesai';
                return true;
              });

              return (
                <div
                  key={dayItem.dateStr}
                  className={`rounded-2xl border-2 transition-all p-4 space-y-3 ${
                    dayItem.isToday
                      ? 'bg-cyan-50/20 border-cyan-500 shadow-md ring-2 ring-cyan-400/20'
                      : dayItem.isSelected
                        ? 'bg-white border-slate-300 shadow-sm'
                        : 'bg-white border-slate-200'
                  }`}
                >
                  {/* Header Hari Dalam Grid */}
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <div className="flex items-center space-x-2">
                      <span className={`w-2.5 h-2.5 rounded-full ${
                        dayItem.isToday ? 'bg-cyan-500 animate-pulse' : dayItem.total > 0 ? (dayItem.completed === dayItem.total ? 'bg-emerald-500' : 'bg-amber-500') : 'bg-slate-300'
                      }`}></span>
                      <div>
                        <h5 className="font-black text-slate-900 text-sm">{dayItem.fullDateLabel}</h5>
                        {dayItem.isToday && (
                          <span className="text-[9px] bg-cyan-500 text-slate-950 font-black px-1.5 py-0.2 rounded-full uppercase">
                            Hari Ini
                          </span>
                        )}
                      </div>
                    </div>
                    
                    <div className="flex items-center space-x-1">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        dayItem.total === 0
                          ? 'bg-slate-100 text-slate-500'
                          : dayItem.completed === dayItem.total
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}>
                        {dayItem.total} Tugas {dayItem.completed > 0 ? `(${dayItem.completed} Selesai)` : ''}
                      </span>
                    </div>
                  </div>

                  {/* Daftar Tugas Hari Tersebut */}
                  {dayFilteredJobs.length === 0 ? (
                    <div className="p-4 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 text-slate-400 text-xs">
                      {dayItem.total === 0 ? 'Tidak ada jadwal pengerjaan' : 'Tidak ada tugas yang cocok dengan filter'}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {dayFilteredJobs.map(wo => {
                        const cust = customers.find(c => c.id === wo.customerId);
                        const unit = units.find(u => u.id === wo.unitId);
                        const jobTypesStr = wo.jobTypes ? wo.jobTypes.join(', ') : (wo.jobType || '-');
                        const isDone = wo.status === 'Selesai';
                        const isWorking = wo.status === 'Sedang dikerjakan';

                        return (
                          <div
                            key={wo.id}
                            className={`p-3 rounded-xl border text-xs space-y-2 transition-all ${
                              isDone
                                ? 'bg-emerald-50/40 border-emerald-200'
                                : isWorking
                                  ? 'bg-amber-50/60 border-amber-300 ring-1 ring-amber-400'
                                  : 'bg-slate-50/70 border-slate-200 hover:border-cyan-300'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1">
                              <div>
                                <span className="font-mono text-[10px] font-bold text-slate-500">{wo.id}</span>
                                <h6 className="font-bold text-slate-900 text-xs">{jobTypesStr}</h6>
                                <p className="text-[11px] text-cyan-800 font-bold flex items-center space-x-1 mt-0.5">
                                  <Clock className="w-3 h-3 text-cyan-600"/>
                                  <span>{wo.startTime} - {wo.endTime} WIB</span>
                                </p>
                              </div>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                isDone
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : isWorking
                                    ? 'bg-amber-500 text-slate-950 animate-pulse'
                                    : wo.status === 'Dalam perjalanan'
                                      ? 'bg-blue-100 text-blue-800'
                                      : 'bg-slate-200 text-slate-700'
                              }`}>
                                {isDone ? '✓ Selesai' : wo.status}
                              </span>
                            </div>

                            <div className="text-[11px] text-slate-600 space-y-0.5 pt-1 border-t border-slate-200/60">
                              <p className="font-semibold text-slate-900 flex items-center space-x-1">
                                <Users className="w-3 h-3 text-slate-400"/>
                                <span>{cust?.name} ({cust?.district})</span>
                              </p>
                              <p className="text-slate-500">
                                Unit: <b>{unit?.brand} {unit?.pk}</b> — {unit?.location}
                              </p>
                            </div>

                            {/* Tombol Aksi Langsung dari Grid */}
                            <div className="pt-1.5 space-y-2 border-t border-slate-200/60">
                              {renderSpkActions(wo)}
                              {isWorking && !wo.beforePhoto && (
                                <button type="button" onClick={() => handleOpenBeforePhotoUpload(wo)} className="rounded-lg border border-cyan-200 bg-cyan-50 px-2.5 py-1.5 text-[10px] font-bold text-cyan-800 hover:bg-cyan-100">
                                  Upload Foto Before
                                </button>
                              )}
                              <div className="flex items-center justify-between gap-2">
                              {isWorking && !wo.beforePhoto && (
                                <button type="button" onClick={() => handleOpenBeforePhotoUpload(wo)} className="rounded-lg border border-cyan-200 bg-cyan-50 px-2.5 py-1.5 text-[10px] font-bold text-cyan-800 hover:bg-cyan-100">
                                  Upload Foto Before
                                </button>
                              )}
                              <a
                                href={`https://wa.me/${formatWhatsAppNumber(cust?.whatsapp || cust?.phone)}?text=Halo%20${encodeURIComponent(cust?.name || '')},%20saya%20teknisi%20Coolpro%20AC.`}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-[10px] flex items-center space-x-1 shadow-sm"
                              >
                                <Phone className="w-3 h-3"/>
                                <span>WA</span>
                              </a>

                              <button
                                onClick={() => {
                                  setSelectedDateStr(wo.scheduleDate);
                                  setViewMode('today');
                                }}
                                className={`px-2.5 py-1 rounded-lg font-bold text-[10px] flex items-center space-x-1 transition-all cursor-pointer ${
                                  isDone
                                    ? 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                                    : 'bg-cyan-600 hover:bg-cyan-700 text-white shadow-sm'
                                }`}
                              >
                                <span>{isDone ? 'Lihat Bukti Selesai' : 'Buka & Kerjakan'}</span>
                                <ChevronRight className="w-3 h-3"/>
                              </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <TrendingUp className="w-5 h-5 text-emerald-700"/>
              <div>
                <p className="text-xs font-bold text-emerald-950">Ingin melihat rincian riwayat yang sudah selesai?</p>
                <p className="text-[11px] text-emerald-700">Tersedia foto sebelum/sesudah, diagnosis, serta rating kepuasan customer.</p>
              </div>
            </div>
            <button
              onClick={() => setViewMode('weekly_history')}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-md transition-all cursor-pointer shrink-0"
            >
              Buka Riwayat Minggu Ini
            </button>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 3. TAMPILAN VIEW: B. RIWAYAT DALAM MINGGU                     */}
      {/* ============================================================== */}
      {viewMode === 'weekly_history' && (
        <div className="space-y-4">
          {/* Header Riwayat Mingguan */}
          <div className="bg-gradient-to-r from-emerald-900 to-slate-900 text-white p-5 rounded-2xl shadow-lg space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-xs text-emerald-400 font-bold uppercase tracking-wider flex items-center space-x-1">
                  <Award className="w-4 h-4"/>
                  <span>Riwayat Dalam Minggu Ini ({weekData.rangeLabel})</span>
                </span>
                <h3 className="text-xl font-black mt-0.5">Rekapitulasi Kinerja Teknisi</h3>
                <p className="text-xs text-slate-300">
                  Daftar seluruh pekerjaan yang telah diselesaikan oleh <b>{activeTech?.name}</b> pada minggu ini.
                </p>
              </div>

              <button
                onClick={() => setShowWeeklyPrintModal(true)}
                className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black rounded-xl text-xs flex items-center space-x-1.5 shadow-md self-start sm:self-auto transition-all cursor-pointer"
              >
                <Printer className="w-4 h-4"/>
                <span>Cetak / Bagikan Rekap</span>
              </button>
            </div>

            {/* 4 Kartu KPI Riwayat Mingguan */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-emerald-800/60">
              <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700/60">
                <p className="text-[10px] text-slate-400 uppercase font-bold">Tugas Selesai</p>
                <p className="text-lg font-black text-emerald-400 mt-0.5">
                  {weeklyCompletedJobs.length} <span className="text-xs font-normal text-slate-400">/ {weeklyAssignedJobs.length}</span>
                </p>
                <span className="text-[9px] text-emerald-300 font-bold">{weeklyCompletionRate}% Berhasil</span>
              </div>

              <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700/60">
                <p className="text-[10px] text-slate-400 uppercase font-bold">Unit AC Selesai</p>
                <p className="text-lg font-black text-cyan-400 mt-0.5">{weeklyUnitsCompleted} Unit</p>
                <span className="text-[9px] text-cyan-300 font-bold">Cuci & Servis</span>
              </div>

              <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700/60">
                <p className="text-[10px] text-slate-400 uppercase font-bold">Total Nilai WO</p>
                <p className="text-sm font-black text-amber-400 mt-1">{formatIDR(weeklyTotalEarnings)}</p>
                <span className="text-[9px] text-amber-300 font-bold">Invoice Terbit</span>
              </div>

              <div className="bg-slate-800/80 p-3 rounded-xl border border-slate-700/60">
                <p className="text-[10px] text-slate-400 uppercase font-bold">Rating Customer</p>
                <p className="text-lg font-black text-amber-300 mt-0.5 flex items-center space-x-1">
                  <span>{weeklyAvgRating}</span>
                  <Star className="w-4 h-4 fill-amber-300"/>
                </p>
                <span className="text-[9px] text-slate-300 font-bold">{weeklyRatedJobs.length} Ulasan</span>
              </div>
            </div>
          </div>

          {/* Distribusi Harian Minggu Ini */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-2.5">
            <h5 className="font-bold text-slate-900 text-xs flex items-center space-x-1.5 uppercase tracking-wider text-slate-500">
              <Calendar className="w-3.5 h-3.5 text-cyan-600"/>
              <span>Distribusi Pengerjaan Harian (Senin s/d Minggu)</span>
            </h5>
            <div className="grid grid-cols-7 gap-1.5 text-center">
              {weekData.days.map((d, i) => (
                <div
                  key={i}
                  className={`p-2 rounded-xl border text-xs ${
                    d.completed > 0
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-bold'
                      : d.total > 0
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-slate-50 border-slate-200 text-slate-400'
                  }`}
                >
                  <p className="text-[10px] text-slate-500">{d.dayShort}</p>
                  <p className="text-xs font-black">{d.dayNum}</p>
                  <span className={`text-[9px] block mt-0.5 rounded px-1 font-bold ${
                    d.completed > 0 ? 'bg-emerald-200 text-emerald-900' : d.total > 0 ? 'bg-amber-200 text-amber-900' : 'text-slate-400'
                  }`}>
                    {d.completed > 0 ? `✓ ${d.completed}` : d.total > 0 ? `${d.total} WO` : '-'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Filter Tab Riwayat */}
          <div className="flex items-center justify-between">
            <h4 className="font-black text-slate-900 text-base">
              Daftar Riwayat Selesai ({weeklyCompletedJobs.length})
            </h4>

            <div className="flex items-center space-x-1 text-xs bg-slate-100 p-1 rounded-xl">
              <button
                onClick={() => setHistoryFilterStatus('all')}
                className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                  historyFilterStatus === 'all' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua ({weeklyCompletedJobs.length})
              </button>
              <button
                onClick={() => setHistoryFilterStatus('with_photos')}
                className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                  historyFilterStatus === 'with_photos' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Ada Foto
              </button>
              <button
                onClick={() => setHistoryFilterStatus('top_rated')}
                className={`px-2.5 py-1 rounded-lg font-bold text-[11px] transition-all cursor-pointer ${
                  historyFilterStatus === 'top_rated' ? 'bg-white shadow-sm text-slate-900' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                5 Bintang ★
              </button>
            </div>
          </div>

          {/* List Kartu Riwayat Selesai */}
          {weeklyCompletedJobs.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <CheckCircle2 className="w-12 h-12 text-slate-300 mx-auto"/>
              <p className="text-slate-800 font-bold text-base">
                Belum ada tugas yang selesai pada rentang {weekData.rangeLabel}.
              </p>
              <p className="text-slate-500 text-xs max-w-md mx-auto">
                Silakan buka tab "Tugas Harian" atau "Grid Perminggu" untuk memulai pengerjaan tugas terjadwal.
              </p>
              <button
                onClick={() => setViewMode('today')}
                className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs rounded-xl shadow-sm cursor-pointer"
              >
                Buka Tugas Hari Ini
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {weeklyCompletedJobs
                .filter(wo => {
                  if (historyFilterStatus === 'with_photos') return wo.beforePhoto || wo.afterPhoto;
                  if (historyFilterStatus === 'top_rated') return wo.rating === 5;
                  return true;
                })
                .map(wo => {
                  const cust = customers.find(c => c.id === wo.customerId);
                  const unit = units.find(u => u.id === wo.unitId);
                  const jobTypesStr = wo.jobTypes ? wo.jobTypes.join(', ') : (wo.jobType || '-');

                  return (
                    <div key={wo.id} className="bg-white rounded-2xl border-2 border-emerald-200 p-5 shadow-sm space-y-4 relative overflow-hidden">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center space-x-2">
                            <span className="font-mono text-xs font-bold text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-lg border border-emerald-300">
                              {wo.id}
                            </span>
                            <span className="text-xs text-slate-500 font-bold">
                              {wo.scheduleDate} • {wo.startTime} - {wo.endTime} WIB
                            </span>
                          </div>
                          <h4 className="font-black text-slate-900 text-base mt-1">{jobTypesStr}</h4>
                        </div>

                        <div className="text-right">
                          <span className="text-xs font-black text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 block">
                            Biaya: {formatIDR(wo.totalCost)}
                          </span>
                          <span className="text-[10px] text-slate-400 mt-0.5 block">Invoice Fisik Terbit</span>
                        </div>
                      </div>

                      {/* Detail Pelanggan & Lokasi */}
                      <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <p className="font-bold text-slate-900 text-sm flex items-center space-x-1">
                            <Users className="w-3.5 h-3.5 text-slate-500"/>
                            <span>{cust?.name}</span>
                          </p>
                          <a
                            href={`https://wa.me/${formatWhatsAppNumber(cust?.whatsapp || cust?.phone)}?text=Halo%20${encodeURIComponent(cust?.name || '')},%20terima%20kasih%20telah%20menggunakan%20jasa%20Coolpro%20AC.`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-700 font-bold hover:underline flex items-center space-x-1"
                          >
                            <Phone className="w-3 h-3"/>
                            <span>Chat Pelanggan ({cust?.phone})</span>
                          </a>
                        </div>
                        <p className="text-slate-600 flex items-start space-x-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0"/>
                          <span>{cust?.address}, {cust?.district}</span>
                        </p>
                        <p className="text-slate-700 font-medium pt-1 border-t border-slate-200/80">
                          Unit AC: <b>{unit?.brand} ({unit?.pk})</b> — {unit?.location} {unit?.serialNo ? `[SN: ${unit.serialNo}]` : ''}
                        </p>
                      </div>

                      {/* Hasil Diagnosis & Tindakan Teknisi */}
                      <div className="bg-emerald-50/60 p-3.5 rounded-xl border border-emerald-200 text-xs space-y-2">
                        <div>
                          <p className="font-bold text-emerald-950 flex items-center space-x-1">
                            <Wrench className="w-3.5 h-3.5 text-emerald-700"/>
                            <span>Hasil Diagnosis & Pemeriksaan Teknisi:</span>
                          </p>
                          <p className="text-emerald-900 mt-0.5 pl-4">{wo.diagnosis || 'Pemeriksaan standar selesai di lokasi.'}</p>
                        </div>

                        <div className="pt-1.5 border-t border-emerald-200/80">
                          <p className="font-bold text-emerald-950 flex items-center space-x-1">
                            <CheckSquare className="w-3.5 h-3.5 text-emerald-700"/>
                            <span>Tindakan & Catatan Pengerjaan:</span>
                          </p>
                          <p className="text-emerald-900 mt-0.5 pl-4">{wo.action || wo.techNotes || 'Pencucian & pengujian selesai tanpa kendala.'}</p>
                        </div>

                        {/* Foto Dokumentasi Sebelum / Sesudah */}
                        <div className="pt-2 border-t border-emerald-200/80 grid grid-cols-2 gap-3">
                          <div>
                            <p className="text-[10px] font-bold text-slate-600 mb-1 flex items-center space-x-1">
                              <Camera className="w-3 h-3 text-slate-400"/>
                              <span>Foto Sebelum (Before):</span>
                            </p>
                            {wo.beforePhoto ? (
                              <div
                                onClick={() => setZoomPhoto({ url: wo.beforePhoto, title: `Foto Sebelum - ${wo.id}` })}
                                className="relative rounded-lg overflow-hidden border border-slate-300 group cursor-pointer"
                              >
                                <img src={wo.beforePhoto} alt="Before" className="w-full h-24 object-cover group-hover:scale-105 transition-transform"/>
                                <span className="absolute bottom-1 right-1 bg-slate-900/80 text-white text-[9px] px-1.5 py-0.5 rounded font-bold flex items-center space-x-0.5">
                                  <Eye className="w-2.5 h-2.5"/>
                                  <span>Perbesar</span>
                                </span>
                              </div>
                            ) : (
                              <div className="h-20 bg-slate-100 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-[10px] text-slate-400 italic">
                                Tidak ada foto
                              </div>
                            )}
                          </div>

                          <div>
                            <p className="text-[10px] font-bold text-slate-600 mb-1 flex items-center space-x-1">
                              <Camera className="w-3 h-3 text-slate-400"/>
                              <span>Foto Sesudah (After):</span>
                            </p>
                            {wo.afterPhoto ? (
                              <div
                                onClick={() => setZoomPhoto({ url: wo.afterPhoto, title: `Foto Sesudah - ${wo.id}` })}
                                className="relative rounded-lg overflow-hidden border border-slate-300 group cursor-pointer"
                              >
                                <img src={wo.afterPhoto} alt="After" className="w-full h-24 object-cover group-hover:scale-105 transition-transform"/>
                                <span className="absolute bottom-1 right-1 bg-slate-900/80 text-white text-[9px] px-1.5 py-0.5 rounded font-bold flex items-center space-x-0.5">
                                  <Eye className="w-2.5 h-2.5"/>
                                  <span>Perbesar</span>
                                </span>
                              </div>
                            ) : (
                              <div className="h-20 bg-slate-100 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-[10px] text-slate-400 italic">
                                Tidak ada foto
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Ulasan & Rating Customer */}
                      {wo.rating > 0 && (
                        <div className="bg-amber-50/70 p-3 rounded-xl border border-amber-200 text-xs flex items-start space-x-2.5">
                          <div className="flex text-amber-500 shrink-0 mt-0.5">
                            {[...Array(5)].map((_, i) => (
                              <Star key={i} className={`w-3.5 h-3.5 ${i < wo.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`}/>
                            ))}
                          </div>
                          <div>
                            <p className="font-bold text-amber-950">Review Kepuasan Pelanggan:</p>
                            <p className="italic text-amber-900 mt-0.5">"{wo.customerReview || 'Pelayanan memuaskan dan AC kembali dingin.'}"</p>
                          </div>
                        </div>
                      )}
                      {renderSpkActions(wo)}
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* 3. TAMPILAN VIEW: C. TUGAS HARIAN / PER TANGGAL (WORKFLOW)     */}
      {/* ============================================================== */}
      {viewMode === 'today' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <div>
              <h4 className="font-black text-slate-900 text-base">Daftar Tugas ({selectedDateStr})</h4>
              <p className="text-xs text-slate-500">
                Pengerjaan langsung dengan 4 tahapan SOP teknisi Coolpro AC.
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-cyan-700 bg-cyan-50 px-2.5 py-1 rounded-lg border border-cyan-200">
              {selectedDateStr === todayStr ? 'Hari Ini' : selectedDateStr > todayStr ? 'Mendatang' : 'Riwayat Lalu'}
            </span>
          </div>

          {selectedDateJobs.length === 0 ? (
            <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 shadow-sm space-y-3">
              <CheckCircle2 className="w-12 h-12 text-slate-300 mx-auto"/>
              <p className="text-slate-800 font-bold text-base">
                Tidak ada jadwal kunjungan pada tanggal {selectedDateStr}.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  onClick={() => setSelectedDateStr(todayStr)}
                  className="px-3.5 py-2 bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs rounded-xl shadow-sm cursor-pointer"
                >
                  Kembali ke Hari Ini ({todayStr})
                </button>
                <button
                  onClick={() => setViewMode('weekly_grid')}
                  className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-xl border border-slate-300 cursor-pointer"
                >
                  Lihat Grid Perminggu
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Tugas Aktif / Pending */}
              {pendingSelectedJobs.length > 0 && (
                <div className="space-y-3">
                  <p className="text-xs font-bold text-amber-700 uppercase tracking-wider flex items-center space-x-1">
                    <Clock className="w-3.5 h-3.5"/>
                    <span>Pekerjaan Aktif ({pendingSelectedJobs.length})</span>
                  </p>

                  {pendingSelectedJobs.map(wo => {
                    const cust = customers.find(c => c.id === wo.customerId);
                    const unit = units.find(u => u.id === wo.unitId);
                    const isWaitingApproval = wo.status === 'Menunggu Persetujuan Pelanggan';
                    const isApproved = wo.status === 'Disetujui Pelanggan';
                    const jobTypesStr = wo.jobTypes ? wo.jobTypes.join(', ') : (wo.jobType || '-');
                    const isFutureJob = wo.scheduleDate > todayStr;

                    return (
                      <div key={wo.id} className={`bg-white rounded-2xl border-2 p-5 shadow-md space-y-4 relative overflow-hidden ${isWaitingApproval ? 'border-amber-400 bg-amber-50/20' : isApproved ? 'border-emerald-500 bg-emerald-50/10' : 'border-slate-200'} ${isFutureJob ? 'opacity-80 bg-slate-50' : ''}`}>
                        <div className={`absolute top-0 right-0 font-bold text-[10px] px-3 py-1 rounded-bl-xl uppercase tracking-wider ${isWaitingApproval ? 'bg-amber-500 text-slate-950 animate-pulse' : isApproved ? 'bg-emerald-600 text-white font-bold' : isFutureJob ? 'bg-slate-400 text-white' : 'bg-slate-900 text-white'}`}>
                          {isFutureJob ? `Terjadwal (${wo.scheduleDate})` : wo.status}
                        </div>

                        <div className="pr-20">
                          <span className="text-xs font-mono font-bold text-cyan-700">{wo.id}</span>
                          <h4 className="font-bold text-slate-900 text-base">{jobTypesStr}</h4>
                          <p className="text-xs text-slate-500 mt-0.5">Jam Kunjungan: <b className="text-slate-800">{wo.startTime} - {wo.endTime} WIB</b></p>
                        </div>

                        <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs space-y-1.5">
                          <p className="font-bold text-slate-900 text-sm flex items-center space-x-1">
                            <Users className="w-3.5 h-3.5 text-slate-500"/>
                            <span>{cust?.name}</span>
                          </p>
                          <p className="text-slate-600 flex items-start space-x-1">
                            <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0"/>
                            <span>{cust?.address}, {cust?.district}</span>
                          </p>
                          <div className="pt-2 flex flex-wrap gap-2">
                            {!isHelper && (
                              <a href={`https://wa.me/${formatWhatsAppNumber(cust?.whatsapp || cust?.phone)}?text=Halo%20${encodeURIComponent(cust?.name || '')},%20saya%20teknisi%20Coolpro%20AC%20siap%20menuju%20lokasi.`} target="_blank" rel="noreferrer" className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg flex items-center space-x-1 shadow-sm">
                                <Phone className="w-3.5 h-3.5"/>
                                <span>WhatsApp Pelanggan</span>
                              </a>
                            )}
                            {cust?.mapLink && (
                              <a href={cust.mapLink} target="_blank" rel="noreferrer" className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-lg flex items-center space-x-1 shadow-sm">
                                <MapPin className="w-3.5 h-3.5"/>
                                <span>Buka Maps</span>
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="p-3 bg-blue-50/70 rounded-xl border border-blue-200 text-xs space-y-1">
                          <p className="font-bold text-blue-900">Unit AC: {unit?.brand} ({unit?.pk}) — {unit?.location}</p>
                          <p className="text-blue-800"><b>Keluhan Pelanggan:</b> {wo.complaint || 'Pemeriksaan / Perawatan berkala standar.'}</p>
                          {wo.diagnosis && <p className="text-blue-700 pt-1 border-t border-blue-200"><b>Diagnosis Awal:</b> {wo.diagnosis}</p>}
                          
                          {wo.onSiteRequestNotes && (
                            <div className={`mt-2 p-3 rounded-lg border text-xs ${wo.adminApprovedForTech ? 'bg-emerald-100 border-emerald-300 text-emerald-900 font-bold' : 'bg-amber-100 border-amber-300 text-amber-900'}`}>
                              <p className="font-bold">Permintaan Tindakan On-Site:</p>
                              <p className="italic">{wo.onSiteRequestNotes}</p>
                              <p className="mt-1">
                                {wo.adminApprovedForTech ? '✓ Disetujui Admin! Silakan klik Mulai Pengerjaan.' : '⏳ Menunggu persetujuan admin & pelanggan...'}
                              </p>
                            </div>
                          )}
                        </div>

                        {isFutureJob && (
                          <div className="p-3 bg-rose-50 rounded-xl border border-rose-200 text-xs text-rose-800 font-bold flex items-center space-x-2">
                            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0"/>
                            <span>Pekerjaan ini terjadwal pada tanggal {wo.scheduleDate}. Tombol aksi dikunci hingga hari H tiba.</span>
                          </div>
                        )}

                        <div className="pt-2 border-t border-slate-100">
                          {renderSpkActions(wo)}
                        </div>

                        <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <p className="text-[11px] font-bold text-slate-400 uppercase">Tahapan Sistem:</p>
                            <p className="text-xs font-semibold text-slate-700">Status: <span className="text-cyan-700 font-bold">{wo.status}</span></p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {(wo.status === 'Sedang dikerjakan' || wo.status === 'Disetujui Pelanggan') && (
                              <button onClick={() => handleOpenOnSiteRequest(wo)} disabled={isFutureJob} className={`px-3 py-2.5 rounded-xl text-xs font-bold shadow-md flex items-center space-x-1.5 ${isFutureJob ? 'bg-slate-300 text-slate-500 cursor-not-allowed' : 'bg-amber-600 hover:bg-amber-700 text-white cursor-pointer'}`}>
                                <Wrench className="w-4 h-4"/>
                                <span>{isWashingSpecialist ? 'Tambah/Ganti Layanan' : 'Tambah Tindakan On-Site'}</span>
                              </button>
                            )}
                            <button 
                              onClick={() => {
                                if (wo.status === 'Sedang dikerjakan') {
                                  setActiveWoForReport(wo);
                                  setReportForm({
                                    diagnosis: wo.diagnosis || 'Pengecekan di lokasi & tindakan on-site selesai.',
                                    action: wo.action || 'Perbaikan dan pencucian sesuai permintaan.',
                                    techNotes: wo.techNotes || 'AC berfungsi normal kembali.',
                                    beforePhoto: wo.beforePhoto || 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?auto=format&fit=crop&w=400&q=80',
                                    afterPhoto: wo.afterPhoto || 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80'
                                  });
                                  setShowReportModal(true);
                                } else {
                                  handleNextStatus(wo);
                                }
                              }} 
                              disabled={isFutureJob || isWaitingApproval || (wo.onSiteRequestNotes && !wo.adminApprovedForTech && wo.status !== 'Disetujui Pelanggan')} 
                              className={`px-4 py-2.5 rounded-xl text-xs font-bold shadow-md transition-all flex items-center space-x-2 cursor-pointer ${(isFutureJob || isWaitingApproval || (wo.onSiteRequestNotes && !wo.adminApprovedForTech && wo.status !== 'Disetujui Pelanggan')) ? 'bg-slate-300 text-slate-500 cursor-not-allowed' : getNextActionColor(wo.status)}`}
                            >
                              <span>{isFutureJob ? 'Terkunci (Bukan Hari Ini)' : isWaitingApproval ? 'Menunggu Persetujuan Pelanggan' : (wo.onSiteRequestNotes && !wo.adminApprovedForTech && wo.status !== 'Disetujui Pelanggan') ? 'Menunggu Persetujuan Admin' : getNextActionLabel(wo.status)}</span>
                              <ChevronRight className="w-4 h-4"/>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Riwayat Selesai Hari Ini */}
              {completedSelectedJobs.length > 0 && (
                <div className="space-y-3 pt-2">
                  <p className="text-xs font-bold text-emerald-700 uppercase tracking-wider flex items-center space-x-1">
                    <CheckCircle2 className="w-3.5 h-3.5"/>
                    <span>Riwayat Selesai Pada Tanggal Ini ({completedSelectedJobs.length})</span>
                  </p>
                  {completedSelectedJobs.map(wo => {
                    const cust = customers.find(c => c.id === wo.customerId);
                    const unit = units.find(u => u.id === wo.unitId);
                    const jobTypesStr = wo.jobTypes ? wo.jobTypes.join(', ') : (wo.jobType || '-');
                    return (
                      <div key={wo.id} className="bg-slate-50 rounded-2xl border border-emerald-200 p-5 shadow-sm space-y-3">
                        <div className="flex justify-between items-start">
                          <div>
                            <span className="text-xs font-mono font-bold text-emerald-700">{wo.id} — SELESAI</span>
                            <h4 className="font-bold text-slate-900 text-base">{jobTypesStr}</h4>
                          </div>
                          <span className="text-xs bg-emerald-100 text-emerald-800 px-2.5 py-1 rounded-full font-bold">Selesai</span>
                        </div>
                        <p className="text-xs text-slate-600">Pelanggan: <b>{cust?.name}</b> ({cust?.address})</p>
                        <p className="text-xs text-slate-500">Unit: {unit?.brand} ({unit?.location}) — Total Tagihan: <b className="text-emerald-700">{formatIDR(wo.totalCost)}</b></p>
                        <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200 text-xs space-y-1.5">
                          <p className="font-bold text-emerald-900">Hasil Diagnosis & Pemeriksaan On-Site:</p>
                          <p className="text-emerald-800">{wo.diagnosis || 'Pemeriksaan standar selesai.'}</p>
                          <p className="font-bold text-emerald-900 pt-1 border-t border-emerald-200">Catatan Pengerjaan & Tindakan:</p>
                          <p className="text-emerald-800">{wo.action || wo.techNotes || 'Pekerjaan selesai dengan baik tanpa kendala.'}</p>

                          <div className="pt-2 border-t border-emerald-200 grid grid-cols-2 gap-3">
                            <div>
                              <p className="text-[10px] font-bold text-slate-500 mb-1">Foto Sebelum:</p>
                              {wo.beforePhoto ? (
                                <img 
                                  src={wo.beforePhoto} 
                                  alt="Before" 
                                  onClick={() => setZoomPhoto({ url: wo.beforePhoto, title: `Foto Sebelum - ${wo.id}` })}
                                  className="w-full h-24 object-cover rounded-lg border cursor-pointer hover:opacity-90 transition-opacity"
                                />
                              ) : (
                                <div className="text-[10px] text-slate-400 italic">Tidak ada foto</div>
                              )}
                            </div>
                            <div>
                              <p className="text-[10px] font-bold text-slate-500 mb-1">Foto Sesudah:</p>
                              {wo.afterPhoto ? (
                                <img 
                                  src={wo.afterPhoto} 
                                  alt="After" 
                                  onClick={() => setZoomPhoto({ url: wo.afterPhoto, title: `Foto Sesudah - ${wo.id}` })}
                                  className="w-full h-24 object-cover rounded-lg border cursor-pointer hover:opacity-90 transition-opacity"
                                />
                              ) : (
                                <div className="text-[10px] text-slate-400 italic">Tidak ada foto</div>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="pt-2 border-t border-emerald-100 flex items-center justify-between">
                          <span className="text-[10px] font-mono font-bold text-emerald-800 bg-emerald-100/80 px-2 py-0.5 rounded border border-emerald-200 flex items-center space-x-1">
                            <FileText className="w-3 h-3 text-emerald-600"/>
                            <span>Invoice Fisik: {`INV-2026-${wo.id.replace('WO-', '')}`}</span>
                          </span>
                          <span className="text-[11px] text-emerald-700 font-bold flex items-center space-x-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600"/>
                            <span>Tersimpan di Sistem</span>
                          </span>
                        </div>
                        {renderSpkActions(wo)}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* 4. MODAL: PERMINTAAN ON-SITE                                   */}
      {/* ============================================================== */}
      {showOnSiteRequestModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmitOnSiteRequest} className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <h3 className="font-black text-slate-900 text-base">{isWashingSpecialist ? 'Tambah / Ganti Layanan' : 'Permintaan Tindakan & Layanan Tambahan'}</h3>
              <button type="button" onClick={() => setShowOnSiteRequestModal(false)} className="text-slate-400 hover:text-slate-600"><XCircle className="w-6 h-6"/></button>
            </div>
            <div className="space-y-3 text-xs">
              <p className="text-slate-600">
                {isWashingSpecialist 
                  ? 'Sebagai Teknisi Spesialis Cuci, Anda dapat memilih pengecekan atau menjadwalkan teknisi servis lanjutan untuk dilaporkan ke admin.' 
                  : 'Beritahu Admin mengenai temuan kerusakan dan tindakan on-site serta pilih jenis layanan tambahan.'}
              </p>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Pilih Jenis Layanan / Pengecekan</label>
                <select value={additionalServiceType} onChange={e => setAdditionalServiceType(e.target.value)} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500">
                  {isWashingSpecialist ? (
                    <>
                      <option value="Pengecekan Unit AC">Pengecekan Unit AC (Rp 100.000)</option>
                      <option value="Jadwalkan Teknisi Servis Lanjutan">Jadwalkan Teknisi Servis Lanjutan (Rp 250.000)</option>
                    </>
                  ) : (
                    serviceTypes.map(s => <option key={s.id} value={s.name}>{s.name} ({formatIDR(s.defaultFee)})</option>)
                  )}
                </select>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Catatan Tindakan & Keterangan *</label>
                <textarea rows={4} required value={onSiteRequestText} onChange={e => setOnSiteRequestText(e.target.value)} className="w-full bg-slate-50 border border-slate-200 p-3 rounded-xl font-medium focus:outline-none focus:border-cyan-500" placeholder="Keterangan pengecekan atau penjadwalan..."></textarea>
              </div>
            </div>
            <div className="pt-2 flex justify-end space-x-2">
              <button type="button" onClick={() => setShowOnSiteRequestModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs cursor-pointer">Batal</button>
              <button type="submit" className="px-5 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold text-xs shadow-md cursor-pointer">Kirim Permintaan ke Admin</button>
            </div>
          </form>
        </div>
      )}

      {spkWo && spkDetails && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm" onClick={() => setSpkWo(null)}>
          <div className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl" onClick={event => event.stopPropagation()}>
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase text-cyan-700">Surat Perintah Kerja</p>
                <h3 className="text-lg font-black text-slate-900">Ringkasan SPK</h3>
                <p className="font-mono text-xs font-bold text-slate-500">{spkWo.id}</p>
              </div>
              <button type="button" onClick={() => setSpkWo(null)} aria-label="Tutup ringkasan SPK" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                <XCircle className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="space-y-1 rounded-xl bg-slate-50 p-3 sm:col-span-2">
                <p className="font-bold text-slate-500">Pelanggan</p>
                <p className="font-bold text-slate-900">{spkDetails.customer?.name || '-'}</p>
                <p className="text-slate-700">{[spkDetails.customer?.address, spkDetails.customer?.district, spkDetails.customer?.city].filter(Boolean).join(', ') || '-'}</p>
                {!isHelper && <p className="text-slate-700">HP/WA: {spkDetails.customer?.whatsapp || spkDetails.customer?.phone || '-'}</p>}
              </div>
              <div className="space-y-1 rounded-xl border border-slate-200 p-3">
                <p className="font-bold text-slate-500">Jenis Layanan</p>
                <p className="text-slate-900">{spkDetails.serviceNames}</p>
              </div>
              <div className="space-y-1 rounded-xl border border-slate-200 p-3">
                <p className="font-bold text-slate-500">Unit AC</p>
                <p className="text-slate-900">{spkDetails.unitDetails}</p>
              </div>
              <div className="space-y-1 rounded-xl border border-slate-200 p-3">
                <p className="font-bold text-slate-500">Jadwal</p>
                <p className="text-slate-900">{spkWo.scheduleDate || '-'} • {spkWo.startTime || '-'} - {spkWo.endTime || '-'} WIB</p>
              </div>
              <div className="space-y-1 rounded-xl border border-slate-200 p-3">
                <p className="font-bold text-slate-500">Status</p>
                <p className="font-bold text-slate-900">{spkWo.status || '-'}</p>
              </div>
              <div className="space-y-1 rounded-xl border border-slate-200 p-3 sm:col-span-2">
                <p className="font-bold text-slate-500">Catatan Awal</p>
                <p className="whitespace-pre-wrap text-slate-900">{spkWo.complaint || spkWo.adminNotes || spkWo.notes || '-'}</p>
              </div>
              <div className="space-y-1 rounded-xl border border-slate-200 p-3 sm:col-span-2">
                <p className="font-bold text-slate-500">Nama Teknisi</p>
                <p className="text-slate-900">{spkDetails.technician?.name || '-'}</p>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-3">
              <button type="button" onClick={() => setSpkWo(null)} className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Tutup</button>
              {!isHelper && (
                <button type="button" onClick={() => handleSendSpkWhatsApp(spkWo)} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700">
                  <MessageSquare className="h-4 w-4" />
                  Kirim SPK via WA
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showStartWorkPhotoModal && activeWoForStart && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
            <div className="border-b border-slate-200 pb-3">
              <p className="text-[10px] font-bold uppercase text-cyan-700">{activeWoForStart.id}</p>
              <h3 className="text-lg font-black text-slate-900">Upload Foto Sebelum (Before)</h3>
              <p className="mt-1 text-xs text-slate-500">{activeWoForStart.status === 'Sedang dikerjakan' ? 'Unggah foto kondisi unit sebelum pekerjaan sebagai dokumentasi susulan.' : 'Ambil foto kondisi unit sebelum pekerjaan dimulai.'}</p>
            </div>

            <input ref={startCameraInputRef} type="file" accept="image/*" capture="environment" onChange={handleStartBeforePhotoSelect} className="hidden" />
            <input ref={startGalleryInputRef} type="file" accept="image/*" onChange={handleStartBeforePhotoSelect} className="hidden" />

            <div className="flex h-52 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
              {startBeforePhoto
                ? <img src={startBeforePhoto} alt="Preview Foto Before" className="h-full w-full object-contain" />
                : <div className="space-y-2 text-center text-slate-500"><Camera className="mx-auto h-8 w-8 text-slate-400"/><p className="text-xs">{activeWoForStart.status === 'Sedang dikerjakan' ? 'Pilih foto Before untuk diunggah.' : 'Foto Before dapat diunggah sekarang atau nanti.'}</p></div>}
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={compressingStartPhoto} onClick={() => startCameraInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-xl bg-cyan-50 px-3 py-2 text-xs font-bold text-cyan-800 hover:bg-cyan-100 disabled:opacity-50">
                <Camera className="h-4 w-4" /> Ambil dari Kamera
              </button>
              <button type="button" disabled={compressingStartPhoto} onClick={() => startGalleryInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50">
                <Upload className="h-4 w-4" /> Pilih dari Galeri
              </button>
            </div>
            {compressingStartPhoto && <p className="text-xs font-semibold text-cyan-700">Mengompres foto...</p>}

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 pt-3">
              <button type="button" disabled={compressingStartPhoto} onClick={() => { setShowStartWorkPhotoModal(false); setActiveWoForStart(null); }} className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Batal</button>
              <button type="button" disabled={compressingStartPhoto || (activeWoForStart.status === 'Sedang dikerjakan' && !startBeforePhoto.startsWith('data:image/jpeg;base64,'))} onClick={handleConfirmStartWork} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
                {activeWoForStart.status === 'Sedang dikerjakan' ? 'Simpan Foto Before' : 'Konfirmasi & Mulai Pekerjaan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showStartWithoutPhotoConfirm && activeWoForStart && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-2xl">
            <p className="text-sm font-semibold leading-relaxed text-slate-800">Anda belum mengambil foto. Tetap mulai pekerjaan dan upload foto nanti?</p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setShowStartWithoutPhotoConfirm(false)} className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">Ambil Foto</button>
              <button type="button" disabled={compressingStartPhoto} onClick={handleStartWorkWithoutPhoto} className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50">Upload Nanti &amp; Mulai Pekerjaan</button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 5. MODAL: LAPORAN AKHIR & PENYELESAIAN TUGAS                    */}
      {/* ============================================================== */}
      {showReportModal && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveReportAndComplete} className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div>
                <span className="text-xs font-mono font-bold text-cyan-700">{activeWoForReport?.id}</span>
                <h3 className="font-black text-slate-900 text-lg">Laporan Akhir Pengerjaan (Teknisi)</h3>
              </div>
              <button type="button" onClick={() => setShowReportModal(false)} className="text-slate-400 hover:text-slate-600"><XCircle className="w-6 h-6"/></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Hasil Diagnosis & Pemeriksaan Lapangan *</label>
                <textarea rows={2} required value={reportForm.diagnosis} onChange={e => setReportForm({...reportForm, diagnosis: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500" placeholder="Hasil pemeriksaan & temuan kerusakan di lokasi..."></textarea>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Tindakan Perbaikan yang Dilakukan *</label>
                <textarea rows={2} required value={reportForm.action} onChange={e => setReportForm({...reportForm, action: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500" placeholder="Tindakan perbaikan atau pencucian..."></textarea>
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">Catatan Akhir Teknisi *</label>
                <textarea rows={2} required value={reportForm.techNotes} onChange={e => setReportForm({...reportForm, techNotes: e.target.value})} className="w-full bg-slate-50 border border-slate-200 p-2.5 rounded-xl font-medium focus:outline-none focus:border-cyan-500" placeholder="Kondisi unit AC setelah selesai pengerjaan..."></textarea>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Foto Sebelum (Before)</label>
                  <input ref={beforeCameraInputRef} type="file" accept="image/*" capture="environment" onChange={event => handleReportPhotoSelect(event, 'beforePhoto')} className="hidden" />
                  <input ref={beforeGalleryInputRef} type="file" accept="image/*" onChange={event => handleReportPhotoSelect(event, 'beforePhoto')} className="hidden" />
                  <div className="mt-2 flex h-32 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                    {reportForm.beforePhoto ? <img src={reportForm.beforePhoto} alt="Preview Foto Sebelum" className="h-full w-full object-contain" /> : <span className="text-[11px] text-slate-500">Belum ada foto</span>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button type="button" disabled={compressingPhoto !== null} onClick={() => beforeCameraInputRef.current?.click()} className="inline-flex items-center gap-1 rounded-lg bg-cyan-50 px-2 py-1.5 text-[10px] font-bold text-cyan-800 hover:bg-cyan-100 disabled:opacity-50"><Camera className="h-3.5 w-3.5"/>Kamera</button>
                    <button type="button" disabled={compressingPhoto !== null} onClick={() => beforeGalleryInputRef.current?.click()} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50"><Upload className="h-3.5 w-3.5"/>Galeri</button>
                    {reportForm.beforePhoto && <button type="button" disabled={compressingPhoto !== null} onClick={() => setReportForm(current => ({ ...current, beforePhoto: '' }))} className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5"/>Hapus</button>}
                  </div>
                  {compressingPhoto === 'beforePhoto' && <p className="mt-1 text-[10px] text-cyan-700">Mengompres foto...</p>}
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Foto Sesudah (After)</label>
                  <input ref={afterCameraInputRef} type="file" accept="image/*" capture="environment" onChange={event => handleReportPhotoSelect(event, 'afterPhoto')} className="hidden" />
                  <input ref={afterGalleryInputRef} type="file" accept="image/*" onChange={event => handleReportPhotoSelect(event, 'afterPhoto')} className="hidden" />
                  <div className="mt-2 flex h-32 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                    {reportForm.afterPhoto ? <img src={reportForm.afterPhoto} alt="Preview Foto Sesudah" className="h-full w-full object-contain" /> : <span className="text-[11px] text-slate-500">Belum ada foto</span>}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <button type="button" disabled={compressingPhoto !== null} onClick={() => afterCameraInputRef.current?.click()} className="inline-flex items-center gap-1 rounded-lg bg-cyan-50 px-2 py-1.5 text-[10px] font-bold text-cyan-800 hover:bg-cyan-100 disabled:opacity-50"><Camera className="h-3.5 w-3.5"/>Kamera</button>
                    <button type="button" disabled={compressingPhoto !== null} onClick={() => afterGalleryInputRef.current?.click()} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1.5 text-[10px] font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50"><Upload className="h-3.5 w-3.5"/>Galeri</button>
                    {reportForm.afterPhoto && <button type="button" disabled={compressingPhoto !== null} onClick={() => setReportForm(current => ({ ...current, afterPhoto: '' }))} className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1.5 text-[10px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"><Trash2 className="h-3.5 w-3.5"/>Hapus</button>}
                  </div>
                  {compressingPhoto === 'afterPhoto' && <p className="mt-1 text-[10px] text-cyan-700">Mengompres foto...</p>}
                </div>
              </div>
            </div>
            <div className="pt-2 flex justify-end space-x-2">
              <button type="button" onClick={() => setShowReportModal(false)} className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs cursor-pointer">Batal</button>
              <button type="submit" disabled={compressingPhoto !== null} className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-md cursor-pointer disabled:opacity-50">Simpan Laporan & Selesaikan Tugas</button>
            </div>
          </form>
        </div>
      )}

      {/* ============================================================== */}
      {/* 6. MODAL: ZOOM FOTO SEBELUM / SESUDAH                          */}
      {/* ============================================================== */}
      {zoomPhoto && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-4" onClick={() => setZoomPhoto(null)}>
          <div className="bg-slate-900 rounded-3xl max-w-lg w-full p-4 space-y-3 shadow-2xl border border-slate-700" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center text-white pb-2 border-b border-slate-800">
              <span className="font-bold text-sm text-cyan-400">{zoomPhoto.title}</span>
              <button onClick={() => setZoomPhoto(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <XCircle className="w-6 h-6"/>
              </button>
            </div>
            <div className="rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 flex items-center justify-center">
              <img src={zoomPhoto.url} alt="Zoom" className="max-h-[70vh] w-auto object-contain"/>
            </div>
            <div className="text-center pt-1">
              <button onClick={() => setZoomPhoto(null)} className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold rounded-xl cursor-pointer">
                Tutup Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 7. MODAL: CETAK / BAGIKAN REKAP RIWAYAT MINGGUAN               */}
      {/* ============================================================== */}
      {showWeeklyPrintModal && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-xl w-full p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-3 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <Printer className="w-5 h-5 text-emerald-600"/>
                <h3 className="font-black text-slate-900 text-base">Rekap Riwayat Kerja Mingguan</h3>
              </div>
              <button onClick={() => setShowWeeklyPrintModal(false)} className="text-slate-400 hover:text-slate-600 cursor-pointer">
                <XCircle className="w-6 h-6"/>
              </button>
            </div>

            <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-black text-slate-900 text-sm">{companySettings.name}</h4>
                  <p className="text-slate-500 text-[11px]">Teknisi: <b>{activeTech?.name}</b> ({activeTech?.roleType})</p>
                </div>
                <div className="text-right">
                  <span className="font-bold text-slate-700 block">Periode:</span>
                  <span className="font-mono text-cyan-800 font-bold">{weekData.rangeLabel}</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 p-2.5 bg-white rounded-xl border border-slate-200 text-center font-bold">
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase">Selesai</span>
                  <span className="text-emerald-700 text-sm font-black">{weeklyCompletedJobs.length} Tugas</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase">Unit AC</span>
                  <span className="text-cyan-700 text-sm font-black">{weeklyUnitsCompleted} Unit</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block uppercase">Nilai WO</span>
                  <span className="text-slate-900 text-xs font-black">{formatIDR(weeklyTotalEarnings)}</span>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <p className="font-bold text-slate-800">Daftar WO Selesai ({weeklyCompletedJobs.length}):</p>
                {weeklyCompletedJobs.map((w, idx) => {
                  const cust = customers.find(c => c.id === w.customerId);
                  return (
                    <div key={w.id} className="p-2 bg-white rounded-lg border border-slate-200 text-[11px] flex justify-between items-center">
                      <div>
                        <span className="font-mono font-bold text-slate-700">{idx + 1}. {w.id} ({w.scheduleDate})</span>
                        <p className="text-slate-600 font-medium">{cust?.name} • {w.jobTypes ? w.jobTypes.join(', ') : w.jobType}</p>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-emerald-700">{formatIDR(w.totalCost)}</span>
                        <span className="text-[9px] block text-slate-400">{w.rating > 0 ? `${w.rating}★ Rating` : 'Selesai'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setShowWeeklyPrintModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 font-bold text-slate-700 text-xs cursor-pointer"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  window.print();
                  setShowWeeklyPrintModal(false);
                }}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-xs shadow-md flex items-center space-x-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4"/>
                <span>Cetak Lembar Rekap</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 17. HELPER MOBILE VIEW (Dedicated Field Assistant Interface)
// ==========================================
function HelperMobileView({ currentUser, technicians, workOrders, customers, units, selectedHelperMobile, setSelectedHelperMobile, showToast, companySettings, todayStr, systemDateInfo }: any) {
  const userRole = getNormalizedRoleFromUser(currentUser).role;
  const isHelper = userRole === 'Helper';
  const canMonitorHelpers = userRole === 'Manager' || userRole === 'Admin';
  const activeHelperId = canMonitorHelpers ? selectedHelperMobile : currentUser?.id;
  const activeHelper = technicians.find((t: any) => t.id === activeHelperId) || (canMonitorHelpers ? technicians.find((t: any) => t.roleType?.includes('Helper') || t.specialty === 'helper') : null);
  const assignedJobs = workOrders.filter((w: any) => w.helperId === activeHelper?.id).sort(compareWorkOrderSchedule);
  
  const currentToday = todayStr || '2026-10-25';
  const [selectedDateStr, setSelectedDateStr] = useState(currentToday);
  const [checklist, setChecklist] = useState<any>({});

  useEffect(() => {
    if (todayStr) {
      setSelectedDateStr(todayStr);
    }
  }, [todayStr]);

  const toggleChecklistItem = (woId: string, itemKey: string) => {
    setChecklist((prev: any) => ({
      ...prev,
      [woId]: {
        ...(prev[woId] || {}),
        [itemKey]: !(prev[woId]?.[itemKey])
      }
    }));
  };

  const helperChecklistItems = [
    { key: 'jet_cleaner', label: 'Jet Cleaner & Selang High Pressure' },
    { key: 'cover_ac', label: 'Plastik Cover / Terpal Corong Cuci AC' },
    { key: 'ladder', label: 'Tangga Lipat Aluminium' },
    { key: 'manifold', label: 'Manifold Gauge Freon R32 / R410A' },
    { key: 'bucket_drain', label: 'Ember Penampung & Selang Pembuangan' },
    { key: 'towels', label: 'Lap Microfiber Kering & Kanebo Bersih' },
    { key: 'ppe', label: 'APD (Sarung Tangan, Masker, Sepatu Karet)' }
  ];

  const [y, m, d] = currentToday.split('-').map(Number);
  const todayDateObj = new Date(y, m - 1, d);
  const weekDays = [];
  for (let i = -3; i <= 3; i++) {
    const dayDate = new Date(todayDateObj);
    dayDate.setDate(todayDateObj.getDate() + i);
    const yyyy = dayDate.getFullYear();
    const mm = String(dayDate.getMonth() + 1).padStart(2, '0');
    const dd = String(dayDate.getDate()).padStart(2, '0');
    const dStr = `${yyyy}-${mm}-${dd}`;
    const count = assignedJobs.filter((w: any) => w.scheduleDate === dStr).length;
    const completedCount = assignedJobs.filter((w: any) => w.scheduleDate === dStr && w.status === 'Selesai').length;
    weekDays.push({
      dateStr: dStr,
      dayName: dayDate.toLocaleDateString('id-ID', { weekday: 'short' }),
      dayNum: dayDate.getDate(),
      fullDateLabel: dayDate.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }),
      isToday: dStr === currentToday,
      isSelected: dStr === selectedDateStr,
      total: count,
      completed: completedCount
    });
  }

  const selectedDateJobs = assignedJobs.filter(w => w.scheduleDate === selectedDateStr);

  return (
    <div className="space-y-6 max-w-xl mx-auto pb-16">
      {/* Helper Profile Card */}
      <div className="bg-slate-900 text-white p-5 rounded-2xl shadow-lg space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-3">
            {companySettings?.logoUrl && (
              <div className="w-10 h-10 rounded-xl bg-slate-800 border border-slate-700 p-1 flex items-center justify-center shrink-0 shadow-inner">
                <img src={companySettings.logoUrl} alt="Logo" className="max-h-full max-w-full object-contain rounded" />
              </div>
            )}
            <div>
              <span className="text-xs text-amber-400 font-bold uppercase tracking-wider">Dashboard Helper Lapangan</span>
              <h3 className="text-xl font-black">{activeHelper?.name}</h3>
              <span className="inline-block mt-1 px-2.5 py-0.5 bg-amber-500 text-slate-950 font-bold text-[10px] rounded-full">
                Jabatan: Helper / Asisten Teknisi Pendingin
              </span>
            </div>
          </div>
          {canMonitorHelpers && (
            <select
              value={selectedHelperMobile}
              onChange={e => setSelectedHelperMobile(e.target.value)}
              className="bg-slate-800 text-white text-xs px-3 py-2 rounded-xl border border-slate-700 font-semibold focus:outline-none focus:border-amber-500"
            >
              {technicians.filter(t => t.roleType?.includes('Helper') || t.specialty === 'helper').map(t => (
                <option key={t.id} value={t.id}>{t.name} (Helper)</option>
              ))}
            </select>
          )}
        </div>

        <div className="bg-amber-950/50 border border-amber-800/60 p-3.5 rounded-xl flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="bg-amber-500 p-2 rounded-lg text-slate-950 font-bold">
              <UserCheck className="w-4 h-4"/>
            </div>
            <div>
              <p className="text-[10px] text-amber-300 uppercase font-bold tracking-wider">Total Penugasan Helper</p>
              <p className="text-sm font-black text-white">{assignedJobs.length} Pekerjaan Terjadwal</p>
            </div>
          </div>
          <span className="text-[10px] bg-amber-500 text-slate-950 font-bold px-2.5 py-1 rounded-full">Aktif Lapangan</span>
        </div>
      </div>

      {/* Week Calendar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
        <div className="flex justify-between items-center">
          <h4 className="font-bold text-slate-900 text-sm flex items-center space-x-1.5">
            <Calendar className="w-4 h-4 text-amber-600"/>
            <span>Pilih Jadwal Pendampingan (1 Minggu)</span>
          </h4>
          <span className="text-xs text-amber-700 font-bold">Pilih hari</span>
        </div>
        <div className="grid grid-cols-7 gap-1.5 pt-1">
          {weekDays.map((item, idx) => (
            <button
              key={idx}
              onClick={() => setSelectedDateStr(item.dateStr)}
              className={`p-2 rounded-xl text-center border transition-all cursor-pointer ${
                item.isSelected
                  ? 'bg-amber-600 text-white border-amber-600 shadow-md ring-2 ring-amber-400/30'
                  : item.isToday
                  ? 'bg-amber-50 border-amber-400'
                  : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <p className={`text-[10px] uppercase font-bold ${item.isSelected ? 'text-amber-100' : 'text-slate-500'}`}>{item.dayName}</p>
              <p className={`text-sm font-black my-0.5 ${item.isSelected ? 'text-white' : item.isToday ? 'text-amber-700' : 'text-slate-800'}`}>{item.dayNum}</p>
              <div className="mt-1 flex flex-col items-center">
                <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold ${
                  item.isSelected
                    ? 'bg-amber-800 text-white'
                    : item.total > 0
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-slate-200 text-slate-600'
                }`}>
                  {item.total} job
                </span>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Assigned Jobs List for Helper */}
      <div className="space-y-4">
        <div className="flex justify-between items-center">
          <h4 className="font-bold text-slate-900 text-base">Tugas Pendampingan ({selectedDateStr})</h4>
          <span className="text-xs font-mono font-bold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
            {selectedDateJobs.length} Tugas Helper
          </span>
        </div>

        {selectedDateJobs.length === 0 ? (
          <div className="bg-white p-12 text-center rounded-2xl border border-slate-200 shadow-sm space-y-2">
            <UserCheck className="w-12 h-12 text-slate-300 mx-auto"/>
            <p className="text-slate-800 font-bold text-base">Tidak ada penugasan pendampingan untuk Anda pada tanggal ini.</p>
            <p className="text-slate-500 text-xs">Pilih tanggal lain di atas atau hubungi Admin operasional jika ada penugasan baru.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {selectedDateJobs.map(wo => {
              const cust = customers.find(c => c.id === wo.customerId);
              const unit = units.find(u => u.id === wo.unitId);
              const leadTech = technicians.find(t => t.id === wo.technicianId);
              const jobTypesStr = wo.jobTypes ? wo.jobTypes.join(', ') : (wo.jobType || '-');
              const woChecklist = checklist[wo.id] || {};

              return (
                <div key={wo.id} className="bg-white rounded-2xl border-2 border-amber-200 p-5 shadow-md space-y-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <span className="text-xs font-mono font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">{wo.id}</span>
                      <h4 className="font-bold text-slate-900 text-base mt-1">{jobTypesStr}</h4>
                      <p className="text-xs text-slate-500">Jadwal: <b className="text-slate-800">{wo.startTime} - {wo.endTime} WIB</b></p>
                    </div>
                    <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-cyan-100 text-cyan-800">
                      Status: {wo.status}
                    </span>
                  </div>

                  {/* Lead Technician Info */}
                  <div className="p-3.5 bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-xl space-y-2">
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="text-[10px] text-cyan-400 uppercase font-bold tracking-wider">Teknisi Utama yang Didampingi</p>
                        <p className="font-black text-sm">{leadTech?.name || 'Teknisi Utama'}</p>
                        <p className="text-[11px] text-slate-300">Spesialisasi: {leadTech?.roleType || leadTech?.specialty}</p>
                      </div>
                      {leadTech?.phone && (
                        <a
                          href={`https://wa.me/${formatWhatsAppNumber(leadTech.phone)}?text=Halo%20Mas%20${encodeURIComponent(leadTech.name)},%20saya%20${encodeURIComponent(activeHelper.name)}%20(Helper)%20siap%20mendampingi%20untuk%20WO%20${wo.id}.`}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg flex items-center space-x-1 shadow-sm"
                        >
                          <Phone className="w-3.5 h-3.5" />
                          <span>Hubungi Teknisi</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Customer & Unit Details */}
                  <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-xs space-y-1.5">
                    <p className="font-bold text-slate-900 text-sm flex items-center space-x-1">
                      <Users className="w-3.5 h-3.5 text-slate-500"/>
                      <span>Pelanggan: {cust?.name}</span>
                    </p>
                    <p className="text-slate-600 flex items-start space-x-1">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0"/>
                      <span>{cust?.address}, {cust?.district}</span>
                    </p>
                    <p className="text-slate-600 pt-1 border-t border-slate-200">
                      Unit AC: <b>{unit?.brand} ({unit?.pk})</b> — Lokasi: <b>{unit?.location}</b>
                    </p>
                    <div className="pt-2 flex flex-wrap gap-2">
                      {!isHelper && (
                        <a
                          href={`https://wa.me/${formatWhatsAppNumber(cust?.whatsapp || cust?.phone)}?text=Halo%20${encodeURIComponent(cust?.name || '')},%20tim%20teknisi%20dan%20helper%20Coolpro%20AC%20siap%20menuju%20lokasi.`}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg flex items-center space-x-1 shadow-sm"
                        >
                          <Phone className="w-3.5 h-3.5"/>
                          <span>WA Pelanggan</span>
                        </a>
                      )}
                      {cust?.mapLink && (
                        <a
                          href={cust.mapLink}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-700 text-white font-bold rounded-lg flex items-center space-x-1 shadow-sm"
                        >
                          <MapPin className="w-3.5 h-3.5"/>
                          <span>Buka Maps</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Checklist Peralatan Helper */}
                  <div className="bg-amber-50/70 p-4 rounded-xl border border-amber-200 text-xs space-y-2.5">
                    <div className="flex justify-between items-center">
                      <p className="font-bold text-amber-900 flex items-center space-x-1.5">
                        <CheckSquare className="w-4 h-4 text-amber-700"/>
                        <span>Checklist Peralatan & APD Helper:</span>
                      </p>
                      <span className="text-[10px] text-amber-800 font-semibold">
                        {Object.values(woChecklist).filter(Boolean).length} / {helperChecklistItems.length} siap
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {helperChecklistItems.map(item => {
                        const isChecked = !!woChecklist[item.key];
                        return (
                          <div
                            key={item.key}
                            onClick={() => toggleChecklistItem(wo.id, item.key)}
                            className={`flex items-center space-x-2 p-2 rounded-lg border cursor-pointer transition-all ${
                              isChecked
                                ? 'bg-amber-100/80 border-amber-400 font-bold text-amber-950'
                                : 'bg-white border-slate-200 text-slate-700 hover:bg-amber-50/50'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {}}
                              className="rounded text-amber-600 focus:ring-amber-500 w-4 h-4 pointer-events-none"
                            />
                            <span className="text-xs">{item.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() => showToast(`Helper ${activeHelper.name} telah mengonfirmasi kesiapan peralatan untuk WO ${wo.id}!`)}
                      className="w-full sm:w-auto px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl shadow-md transition-all flex items-center justify-center space-x-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4"/>
                      <span>Konfirmasi Kesiapan Pendampingan</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ==========================================
// 18. ROLE NORMALIZATION & AUTHENTICATION ENGINE
// ==========================================
const getNormalizedRoleFromUser = (user: any): { role: string; defaultTab: string; techId?: string; helperId?: string } => {
  if (!user) return { role: 'Manager', defaultTab: 'dashboard' };
  const rType = (user.roleType || user.role || '').toLowerCase();
  const spec = (user.specialty || '').toLowerCase();

  if (rType.includes('manager') || spec === 'manager') {
    return { role: 'Manager', defaultTab: 'dashboard' };
  }
  if (rType.includes('admin') || rType.includes('karyawan') || spec === 'admin' || spec === 'staff') {
    return { role: 'Admin', defaultTab: 'dashboard' };
  }
  if (rType.includes('helper') || spec === 'helper') {
    return { role: 'Helper', defaultTab: 'helper_mobile', helperId: user.id };
  }
  if (rType.includes('teknisi') || spec === 'cuci' || spec === 'repair') {
    return { role: 'Teknisi', defaultTab: 'tech_mobile', techId: user.id };
  }
  return { role: 'Manager', defaultTab: 'dashboard' };
};

const findUserByLoginIdentifier = (identifier: string, techniciansList: any[]) => {
  const clean = (identifier || '').trim().toLowerCase();
  if (!clean) return null;
  return techniciansList.find((t: any) => {
    const uname = (t.username || '').toLowerCase();
    const phone = (t.phone || '').replace(/[^0-9]/g, '');
    const name = (t.name || '').toLowerCase();
    const cleanId = (t.id || '').toLowerCase();

    if (uname === clean) return true;
    if (cleanId === clean) return true;
    if (phone === clean.replace(/[^0-9]/g, '') && phone.length > 5) return true;
    if (name === clean || name.startsWith(clean)) return true;

    // Aliases for fast user testing
    if (clean === 'manager' && (t.roleType?.includes('Manager') || t.specialty === 'manager')) return true;
    if (clean === 'admin' && (t.roleType?.includes('Admin') || t.specialty === 'admin')) return true;
    if (clean === 'budi' && name.includes('budi')) return true;
    if (clean === 'agus' && name.includes('agus')) return true;
    if (clean === 'joko' && name.includes('joko')) return true;
    if (clean === 'ahmad' && name.includes('ahmad')) return true;
    if (clean === 'rian' && name.includes('rian')) return true;
    if (clean === 'dimas' && name.includes('dimas')) return true;
    if (clean === 'siti' && name.includes('siti')) return true;
    if (clean === 'dewi' && name.includes('dewi')) return true;
    return false;
  });
};

function LoginScreen({ technicians, onLogin, onActivate, onTechniciansRefresh, showToast, todayStr, systemDateInfo, companySettings, onInstall, canInstall }: any) {
  const invitedPhone = new URLSearchParams(window.location.search).get('invite') || '';
  const savedTechPhone = sessionStorage.getItem('coolpro_last_tech_phone') || '';
  const savedTech = savedTechPhone ? technicians.find((tech: any) => normalizePhone(tech.phone || '') === normalizePhone(savedTechPhone)) : null;
  const savedTechRole = savedTech ? getNormalizedRoleFromUser(savedTech).role : '';
  const hasPersonalTech = Boolean(savedTech?.isActivated && (savedTechRole === 'Teknisi' || savedTechRole === 'Helper'));
  const [activeLoginTab, setActiveLoginTab] = useState<'form' | 'technician'>(() => invitedPhone || hasPersonalTech ? 'technician' : 'form');
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [techPhoneInput, setTechPhoneInput] = useState(invitedPhone || savedTechPhone);
  const [matchedTechnician, setMatchedTechnician] = useState<any>(null);
  const [techLookupComplete, setTechLookupComplete] = useState(false);
  const [techMode, setTechMode] = useState<'login' | 'activate' | 'forgot'>('login');
  const [techPinInput, setTechPinInput] = useState('');
  const [activationPin, setActivationPin] = useState('');
  const [activationPinConfirm, setActivationPinConfirm] = useState('');
  const [resetPin, setResetPin] = useState('');
  const [resetPinConfirm, setResetPinConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loginError, setLoginError] = useState('');
  const [technicianError, setTechnicianError] = useState('');

  // Live detection of role while user types
  const detectedUser = usernameInput.trim() ? findUserByLoginIdentifier(usernameInput, technicians) : null;
  const detectedNormalized = detectedUser ? getNormalizedRoleFromUser(detectedUser) : null;

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');

    if (!usernameInput.trim()) {
      setLoginError('Silakan masukkan Username atau ID Karyawan!');
      return;
    }
    if (!passwordInput) {
      setLoginError('Silakan masukkan Password akun Anda!');
      return;
    }

    const matched = findUserByLoginIdentifier(usernameInput, technicians);
    if (!matched) {
      setLoginError('Username atau ID Karyawan tidak ditemukan dalam database staf.');
      return;
    }

    const matchedRole = getNormalizedRoleFromUser(matched).role;
    if (matchedRole === 'Teknisi' || matchedRole === 'Helper') {
      setActiveLoginTab('technician');
      handleTechPhoneChange(matched.phone || '');
      setTechnicianError('Akun Teknisi/Helper harus login menggunakan nomor HP terdaftar dan PIN 6 digit.');
      return;
    }

    const isPwValid = matched.password === passwordInput || matched.pin === passwordInput;

    if (!isPwValid) {
      setLoginError('Password yang Anda masukkan salah. Periksa kembali atau gunakan password akun.');
      return;
    }

    onLogin(matched);
  };

  const lookupTechnician = async (phone: string) => {
    const normalizedInput = normalizePhone(phone);
    if (normalizedInput.length < 8) {
      setTechLookupComplete(false);
      setMatchedTechnician(null);
      setTechnicianError('Masukkan nomor HP yang valid untuk melanjutkan.');
      return null;
    }

    try {
      const collections = await getFirebaseCollections(['coolpro_technicians']);
      if (!Array.isArray(collections.coolpro_technicians)) throw new Error('Data Master Teknisi tidak tersedia di Firestore.');
      const latestTechnicians = collections.coolpro_technicians;
      onTechniciansRefresh(latestTechnicians);
      const matched = latestTechnicians.find((tech: any) => {
        const roleFields = [tech.roleType, tech.role, tech.specialty].filter(Boolean).join(' ').toLowerCase();
        return normalizePhone(tech.phone || '') === normalizedInput &&
          !roleFields.includes('manager') && !roleFields.includes('admin');
      });
      setTechLookupComplete(true);
      setMatchedTechnician(matched || null);
      if (!matched) setTechnicianError('Nomor HP tidak terdaftar di sistem. Silakan hubungi Admin.');
      else {
        setTechnicianError('');
        if (techMode !== 'forgot') setTechMode(matched.pin ? 'login' : 'activate');
      }
      return matched ? { technician: matched, technicians: latestTechnicians } : null;
    } catch (error) {
      console.error('Gagal memverifikasi nomor teknisi:', error);
      setTechLookupComplete(false);
      setMatchedTechnician(null);
      setTechnicianError(error instanceof Error ? error.message : String(error));
      return null;
    }
  };

  const handleTechnicianLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = await lookupTechnician(techPhoneInput);
    if (!result) return;
    const { technician } = result;
    if (!technician.pin) {
      setTechMode('activate');
      setTechnicianError('Akun belum memiliki PIN. Buat PIN untuk mengaktifkan akun.');
      return;
    }
    if (!/^\d{6}$/.test(techPinInput) || technician.pin !== techPinInput) {
      setTechnicianError('PIN salah. Periksa kembali PIN 6 digit Anda.');
      return;
    }
    onLogin(technician);
  };

  const handleActivation = async (e: React.FormEvent) => {
    e.preventDefault();
    setTechnicianError('');
    if (!/^\d{6}$/.test(activationPin) || activationPin !== activationPinConfirm) {
      setTechnicianError(!/^\d{6}$/.test(activationPin) ? 'PIN harus terdiri dari 6 angka.' : 'Konfirmasi PIN tidak sama.');
      return;
    }
    const result = await lookupTechnician(techPhoneInput);
    if (!result) return;
    if (result.technician.pin) {
      setTechMode('login');
      setTechnicianError('Akun sudah memiliki PIN. Masukkan PIN untuk login atau pilih Lupa PIN.');
      return;
    }
    try {
      await onActivate(result.technician, activationPin, true, result.technicians);
    } catch (error) {
      setTechnicianError(error instanceof Error ? error.message : String(error));
    }
  };

  const handleResetPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(resetPin) || resetPin !== resetPinConfirm) {
      setTechnicianError(!/^\d{6}$/.test(resetPin) ? 'PIN baru harus terdiri dari 6 angka.' : 'Konfirmasi PIN tidak sama.');
      return;
    }
    const result = await lookupTechnician(techPhoneInput);
    if (!result) return;
    try {
      await onActivate(result.technician, resetPin, false, result.technicians);
      setTechMode('login');
      setTechPinInput('');
      setResetPin('');
      setResetPinConfirm('');
      setTechnicianError('PIN berhasil diperbarui. Silakan login dengan PIN baru.');
    } catch (error) {
      setTechnicianError(error instanceof Error ? error.message : String(error));
    }
  };

  const handleTechPhoneChange = (phone: string) => {
    setTechPhoneInput(phone);
    setMatchedTechnician(null);
    setTechLookupComplete(false);
    setTechMode('login');
    setTechnicianError('');
    setTechPinInput('');
  };

  // Group quick accounts by role
  const managerAccount = technicians.find((t: any) => t.roleType?.includes('Manager') || t.specialty === 'manager') || technicians[0];
  const adminAccount = technicians.find((t: any) => t.roleType?.includes('Admin') || t.specialty === 'admin') || technicians[1];
  const techCuciAccount = technicians.find((t: any) => t.specialty === 'cuci' || t.roleType?.includes('Cuci')) || technicians[0];
  const techRepairAccount = technicians.find((t: any) => t.specialty === 'repair' || t.roleType?.includes('Repair')) || technicians[3];
  const helperAccount = technicians.find((t: any) => t.roleType?.includes('Helper') || t.specialty === 'helper') || technicians[4];

  const quickRolesList = [
    {
      user: managerAccount,
      roleBadge: 'Manager',
      badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
      iconColor: 'bg-purple-600',
      title: 'Manager / Direktur',
      desc: 'Hak akses penuh seluruh modul sistem, analitik keuangan, operasional, & pengaturan master.'
    },
    {
      user: adminAccount,
      roleBadge: 'Admin Operasional',
      badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
      iconColor: 'bg-blue-600',
      title: 'Admin Operasional & CS',
      desc: 'Kelola Work Order, terbitkan Invoice A5 & SPK resmi, kelola pelanggan, stok sparepart & kupon promo.'
    },
    {
      user: techCuciAccount,
      roleBadge: 'Teknisi Lapangan',
      badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
      iconColor: 'bg-cyan-600',
      title: 'Teknisi Spesialis Cuci AC',
      desc: 'Tampilan mobile HP teknisi: alur cuci berkala, foto sebelum/sesudah, dan checklist cuci.'
    },
    {
      user: techRepairAccount,
      roleBadge: 'Teknisi Lapangan',
      badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
      iconColor: 'bg-rose-600',
      title: 'Teknisi Spesialis Repair',
      desc: 'Tampilan mobile HP teknisi: diagnosa kerusakan berat, penggantian suku cadang, bongkar pasang & freon.'
    },
    {
      user: helperAccount,
      roleBadge: 'Helper Lapangan',
      badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      iconColor: 'bg-amber-600',
      title: 'Helper / Asisten Teknisi',
      desc: 'Tampilan mobile HP helper: checklist peralatan, persiapan unit tangga/jet cleaner, dan asistensi teknisi.'
    }
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between font-sans selection:bg-cyan-500 selection:text-slate-950 relative overflow-hidden">
      {/* Background Glow Accents */}
      <div className="absolute top-0 left-1/4 w-96 h-96 bg-cyan-600/10 rounded-full blur-3xl pointer-events-none"></div>
      <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-emerald-600/10 rounded-full blur-3xl pointer-events-none"></div>

      {/* Top Header Bar */}
      <header className="p-4 sm:p-6 border-b border-slate-800/80 bg-slate-900/60 backdrop-blur-md flex items-center justify-between z-10">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-cyan-600 to-blue-500 flex items-center justify-center shadow-lg shadow-cyan-500/20 text-white font-black">
            <Wrench className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h1 className="font-black text-base sm:text-lg tracking-tight text-white uppercase">
                {companySettings?.name || 'COOLPRO AC JAKARTA'}
              </h1>
              <span className="bg-cyan-500/20 text-cyan-300 text-[10px] font-black px-2 py-0.5 rounded-full border border-cyan-500/30">
                PRO
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-medium">Sistem Informasi Servis AC & Manajemen Lapangan</p>
          </div>
        </div>

        {/* Realtime Clock Badge */}
        <div className="hidden sm:flex items-center space-x-2 text-xs bg-slate-800/80 px-3 py-1.5 rounded-xl border border-slate-700">
          <Clock className="w-3.5 h-3.5 text-cyan-400" />
          <span className="font-bold text-slate-300">{todayStr}</span>
          <span>•</span>
          <LiveClockTime isRealtime={systemDateInfo?.isRealtime ?? true} staticTime={systemDateInfo?.timeStr || '09:00:00'} className="font-mono font-bold text-cyan-300" />
        </div>
      </header>

      {/* Main Login Card Container */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6 z-10">
        <div className="w-full max-w-2xl bg-slate-900/90 border border-slate-800 shadow-2xl rounded-3xl p-5 sm:p-8 space-y-6 backdrop-blur-xl">
          {/* Header Description */}
          <div className="text-center space-y-1.5">
            <div className="inline-flex items-center space-x-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs px-3 py-1 rounded-full font-bold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Otentikasi & Deteksi Role Otomatis</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              Selamat Datang di Portal Coolpro AC
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 max-w-lg mx-auto">
              Silakan login untuk mengakses sistem kerja. Hak akses dan dashboard kerja Anda akan otomatis disesuaikan dengan Role akun yang Anda gunakan.
            </p>
          </div>

          {canInstall && (
            <button type="button" onClick={onInstall} className="mx-auto flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20">
              <Download className="w-4 h-4" />
              <span>Install Aplikasi Coolpro AC</span>
            </button>
          )}

          <div className="flex justify-center gap-2">
            <button type="button" onClick={() => setActiveLoginTab('technician')} className={`rounded-lg px-3 py-2 text-xs font-bold ${activeLoginTab === 'technician' ? 'bg-emerald-500 text-slate-950' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
              Login / Aktivasi Teknisi
            </button>
            <button type="button" onClick={() => { setActiveLoginTab('form'); setLoginError(''); }} className={`rounded-lg px-3 py-2 text-xs font-bold ${activeLoginTab === 'form' ? 'bg-cyan-500 text-slate-950' : 'border border-slate-700 text-slate-300 hover:bg-slate-800'}`}>
              Login Manager / Username &amp; Password
            </button>
          </div>

          {activeLoginTab === 'technician' && (
            <div className="mx-auto max-w-md space-y-4">
              <div className="text-center">
                <h3 className="text-lg font-black text-white">{techMode === 'activate' ? 'Aktivasi Akun Teknisi' : techMode === 'forgot' ? 'Reset PIN Teknisi' : 'Login Teknisi'}</h3>
                <p className="text-xs text-slate-400">Masukkan nomor HP yang terdaftar di Master Teknisi &amp; Karyawan.</p>
              </div>
              <label className="block space-y-1 text-xs font-bold text-slate-300">
                Nomor HP
                <input type="tel" inputMode="tel" value={techPhoneInput} onChange={event => handleTechPhoneChange(event.target.value)} placeholder="08xxxxxxxxxx atau +628xxxxxxxxxx" className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none" />
              </label>
              <button type="button" onClick={() => { setTechMode('login'); void lookupTechnician(techPhoneInput); }} className="w-full rounded-xl border border-slate-600 bg-slate-800 py-2.5 text-xs font-bold text-white hover:bg-slate-700">Periksa Nomor HP</button>
              {technicianError && <p role="alert" className={`rounded-lg border p-2 text-xs ${techLookupComplete && !matchedTechnician ? 'border-rose-500/50 bg-rose-500/10 text-rose-300' : 'border-amber-500/40 bg-amber-500/10 text-amber-200'}`}>{technicianError}</p>}
              {techLookupComplete && !matchedTechnician && (
                <a href={`https://wa.me/6285111045960?text=${encodeURIComponent(`Halo Admin, nomor HP saya ${techPhoneInput} tidak terdaftar di sistem Coolpro AC. Mohon bantu periksa akun saya.`)}`} target="_blank" rel="noreferrer" className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-sm font-black text-white hover:bg-emerald-500">
                  <MessageCircle className="h-4 w-4" /> Hubungi Admin via WA
                </a>
              )}
              {matchedTechnician && techLookupComplete && techMode === 'login' && (
                <form onSubmit={handleTechnicianLogin} className="space-y-3">
                  <p className="text-center text-xs text-cyan-300">Halo, {matchedTechnician.name}. Masukkan PIN 6 digit.</p>
                  <input type="password" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={techPinInput} onChange={event => { setTechPinInput(event.target.value.replace(/\D/g, '').slice(0, 6)); setTechnicianError(''); }} aria-label="PIN 6 digit" className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-center font-mono text-2xl text-white focus:border-cyan-500 focus:outline-none" />
                  <button type="submit" className="w-full rounded-xl bg-cyan-500 py-3 text-sm font-black text-slate-950 hover:bg-cyan-400">Masuk dengan PIN</button>
                  <button type="button" onClick={() => { setTechMode('forgot'); setTechPhoneInput(''); setMatchedTechnician(null); setTechLookupComplete(false); setTechnicianError(''); setResetPin(''); setResetPinConfirm(''); }} className="block w-full text-center text-xs font-bold text-slate-300 underline hover:text-white">Lupa PIN?</button>
                </form>
              )}
              {matchedTechnician && techLookupComplete && techMode === 'activate' && (
                <form onSubmit={handleActivation} className="space-y-3">
                  <p className="text-center text-xs text-emerald-300">Akun {matchedTechnician.name} terdaftar dan belum memiliki PIN.</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block space-y-1 text-xs font-bold text-slate-300">Buat PIN 6 digit<input type="password" inputMode="numeric" maxLength={6} value={activationPin} onChange={event => setActivationPin(event.target.value.replace(/\D/g, '').slice(0, 6))} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none" /></label>
                    <label className="block space-y-1 text-xs font-bold text-slate-300">Konfirmasi PIN<input type="password" inputMode="numeric" maxLength={6} value={activationPinConfirm} onChange={event => setActivationPinConfirm(event.target.value.replace(/\D/g, '').slice(0, 6))} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm text-white focus:border-emerald-500 focus:outline-none" /></label>
                  </div>
                  <button type="submit" className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-black text-slate-950 hover:bg-emerald-400">Buat PIN &amp; Aktivasi</button>
                </form>
              )}
              {matchedTechnician && techLookupComplete && techMode === 'forgot' && (
                <form onSubmit={handleResetPin} className="space-y-3">
                  <p className="text-center text-xs text-amber-200">Akun terdaftar: {matchedTechnician.name}. Buat PIN baru.</p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block space-y-1 text-xs font-bold text-slate-300">PIN baru 6 digit<input type="password" inputMode="numeric" maxLength={6} value={resetPin} onChange={event => setResetPin(event.target.value.replace(/\D/g, '').slice(0, 6))} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm text-white focus:border-amber-500 focus:outline-none" /></label>
                    <label className="block space-y-1 text-xs font-bold text-slate-300">Konfirmasi PIN<input type="password" inputMode="numeric" maxLength={6} value={resetPinConfirm} onChange={event => setResetPinConfirm(event.target.value.replace(/\D/g, '').slice(0, 6))} className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 font-mono text-sm text-white focus:border-amber-500 focus:outline-none" /></label>
                  </div>
                  <button type="submit" className="w-full rounded-xl bg-amber-400 py-3 text-sm font-black text-slate-950 hover:bg-amber-300">Simpan PIN Baru</button>
                  <button type="button" onClick={() => { setTechMode('login'); setTechnicianError(''); }} className="block w-full text-center text-xs text-slate-400 underline hover:text-white">Kembali ke Login Teknisi</button>
                </form>
              )}
            </div>
          )}

          {/* TAB 2: MANUAL FORM LOGIN */}
          {activeLoginTab === 'form' && (
            <form onSubmit={handleFormSubmit} className="space-y-4">
              {loginError && (
                <div className="p-3 bg-rose-500/20 border border-rose-500/40 rounded-xl text-rose-300 text-xs flex items-center space-x-2 animate-shake">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{loginError}</span>
                </div>
              )}

              {/* Username Input with Live Detection */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300 block">
                    Username / ID Karyawan *
                  </label>
                  {detectedUser && detectedNormalized && (
                    <span className="text-[11px] font-bold text-emerald-400 flex items-center space-x-1 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span>Terdeteksi: {detectedUser.name} ({detectedNormalized.role})</span>
                    </span>
                  )}
                </div>

                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <User className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={usernameInput}
                    onChange={e => { setUsernameInput(e.target.value); setLoginError(''); }}
                    placeholder="Contoh: USR10001, USR11223, USR73921, atau ketik manager/admin/budi"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-3 py-2.5 text-xs text-white placeholder-slate-500 font-medium focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500"
                    autoFocus
                  />
                </div>
              </div>

              {/* Password Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300 block">
                    Password Akun *
                  </label>
                </div>

                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                    <Key className="w-4 h-4" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={passwordInput}
                    onChange={e => { setPasswordInput(e.target.value); setLoginError(''); }}
                    placeholder="Masukkan password akun Anda"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-10 pr-10 py-2.5 text-xs text-white placeholder-slate-500 font-medium focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-500 hover:text-slate-300 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Remember Me Checkbox */}
              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center space-x-2 text-xs text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={e => setRememberMe(e.target.checked)}
                    className="rounded bg-slate-950 border-slate-700 text-cyan-600 focus:ring-cyan-500"
                  />
                  <span>Ingat saya di browser ini (Tetap masuk saat browser ditutup)</span>
                </label>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                className="w-full py-3 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-black text-xs sm:text-sm rounded-xl shadow-lg shadow-cyan-500/20 flex items-center justify-center space-x-2 transition-all cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Masuk ke Sistem (Baca Hak Akses Role Otomatis)</span>
              </button>

            </form>
          )}

          {/* Persistent Data Guarantee Badge */}
          <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
            <div className="flex items-center space-x-1.5 text-emerald-400">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span><b>Data Tersimpan Permanen:</b> Tidak terhapus saat browser ditutup.</span>
            </div>
            <span className="font-mono text-slate-600 hidden sm:inline">Coolpro Engine v2.4</span>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="p-4 text-center text-xs text-slate-600 border-t border-slate-900 bg-slate-950/60 z-10">
        Copyright : Coolpro AC Jakarta By Andi Ridwan • Sistem Informasi Manajemen AC Terpadu
      </footer>
    </div>
  );
}

const FINANCIAL_EXPENSE_CATEGORIES = ['Beli part & freon', 'Komisi teknisi', 'Biaya operasional', 'Pinjaman karyawan', 'Gaji / Bayar Helper', 'Gaji Karyawan'];
const FINANCIAL_PROFIT_EXPENSE_CATEGORIES = ['Komisi teknisi', 'Biaya operasional', 'Gaji / Bayar Helper', 'Gaji Karyawan'];
const FINANCIAL_PERIODS = ['Hari ini', 'Kemarin', '7 hari', 'Bulan ini', 'Bulan lalu', 'Tahun ini'];
const FINANCIAL_MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const getCurrentWibYear = () => Number(WIB_DATE_FORMATTER.format(new Date()).slice(0, 4));
const getFinancialDateParts = (value: any) => {
  let dateKey = typeof value === 'string' ? value : '';
  if (value instanceof Date) dateKey = WIB_DATE_FORMATTER.format(value);
  else if (value && typeof value.toDate === 'function') dateKey = WIB_DATE_FORMATTER.format(value.toDate());
  const match = /^(\d{4})-(\d{2})/.exec(dateKey);
  return match ? { year: Number(match[1]), month: match[2] } : null;
};
const getFinancialYears = (dates: any[]) => [...new Set([getCurrentWibYear(), ...dates.map(date => getFinancialDateParts(date)?.year).filter((year): year is number => Number.isInteger(year))])].sort((first, second) => second - first);
const financeDateMatchesYearMonth = (date: any, year: number, month: string) => {
  const parts = getFinancialDateParts(date);
  return Boolean(parts && parts.year === year && (month === 'all' || parts.month === month));
};
const dateKeyFromDate = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const parseFinancialDate = (value: string) => {
  const parsed = new Date(`${value || '2000-01-01'}T12:00:00`);
  return Number.isNaN(parsed.getTime()) ? new Date(2000, 0, 1, 12) : parsed;
};
const getFinancialDateRange = (period: string, today: string) => {
  const date = parseFinancialDate(today);
  if (period === 'Hari ini') return [today, today];
  if (period === 'Kemarin') {
    date.setDate(date.getDate() - 1);
    const key = dateKeyFromDate(date);
    return [key, key];
  }
  if (period === '7 hari') {
    const end = parseFinancialDate(today);
    date.setDate(date.getDate() - 6);
    return [dateKeyFromDate(date), dateKeyFromDate(end)];
  }
  if (period === 'Bulan ini') return [dateKeyFromDate(new Date(date.getFullYear(), date.getMonth(), 1, 12)), today];
  if (period === 'Bulan lalu') return [
    dateKeyFromDate(new Date(date.getFullYear(), date.getMonth() - 1, 1, 12)),
    dateKeyFromDate(new Date(date.getFullYear(), date.getMonth(), 0, 12))
  ];
  return [`${date.getFullYear()}-01-01`, today];
};
const financeDateInRange = (date: string, range: string[]) => Boolean(date) && date >= range[0] && date <= range[1];
const getWoServiceEntries = (wo: any) => {
  const units = Array.isArray(wo.units) ? wo.units : [];
  const entries = units.flatMap((unit: any) => {
    const names = Array.isArray(unit.serviceNames) ? unit.serviceNames : [];
    return names.map((name: string) => ({ name, fee: Number(unit.serviceFee) / Math.max(names.length, 1) || 0 }));
  });
  if (entries.length) {
    const recordedFees = entries.reduce((sum: number, entry: any) => sum + entry.fee, 0);
    return recordedFees > 0 ? entries : entries.map((entry: any) => ({ ...entry, fee: (Number(wo.serviceFee) || 0) / entries.length }));
  }
  const names = Array.isArray(wo.jobTypes) && wo.jobTypes.length ? wo.jobTypes : [wo.jobType || 'Servis'];
  return names.map((name: string) => ({ name, fee: (Number(wo.serviceFee) || 0) / names.length }));
};
const getServiceCommission = (wo: any, serviceTypes: any[]) => getWoServiceEntries(wo).reduce((sum: number, entry: any) => {
  const service = serviceTypes.find((item: any) => item.name === entry.name);
  if (!service) return sum;
  const value = Number(service.commissionValue) || 0;
  return sum + (service.commissionType === 'percent' ? entry.fee * value / 100 : value);
}, 0);
const getWorkOrderDate = (wo: any) => wo.scheduleDate || wo.orderDate || '';
const getInvoiceForWo = (wo: any, invoices: any[]) => invoices.find((invoice: any) => invoice.woId === wo.id);
const getPaidIncomeDate = (invoice: any) => invoice?.paymentDate || invoice?.date || '';
const escapeCsvCell = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
const exportFinanceCsv = (filename: string, sections: { title: string; rows: unknown[][] }[]) => {
  const contents = sections.flatMap(section => [[section.title], ...section.rows, ['']])
    .map(row => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${contents}`], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
const exportFinancePdf = (filename: string, title: string, subtitle: string, sections: { title: string; headers: string[]; rows: unknown[][] }[]) => {
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 14;
  let y = margin;
  const addPageIfNeeded = (height: number) => {
    if (y + height > pageHeight - margin) {
      pdf.addPage();
      y = margin;
    }
  };
  pdf.setFillColor(8, 47, 73);
  pdf.rect(0, 0, pageWidth, 27, 'F');
  pdf.setTextColor(255, 255, 255);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  pdf.text('COOLPRO AC JAKARTA', margin, 11);
  pdf.setFontSize(12);
  pdf.text(title, margin, 19);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(9);
  pdf.text(subtitle, pageWidth - margin, 19, { align: 'right' });
  y = 35;
  sections.forEach(section => {
    addPageIfNeeded(18);
    pdf.setTextColor(8, 47, 73);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.text(section.title, margin, y);
    y += 6;
    const columnCount = Math.max(section.headers.length, 1);
    const colWidth = (pageWidth - margin * 2) / columnCount;
    const drawRow = (values: unknown[], header = false) => {
      const cellLines = section.headers.map((_, index) =>
        pdf.splitTextToSize(String(values[index] ?? ''), colWidth - 3) as string[]
      );
      const rowHeight = Math.max(7, ...cellLines.map(lines => lines.length * 4 + 2));
      addPageIfNeeded(rowHeight + 1);
      if (header) {
        pdf.setFillColor(224, 242, 254);
        pdf.rect(margin, y - 4, pageWidth - margin * 2, rowHeight, 'F');
      }
      pdf.setTextColor(header ? 8 : 51, header ? 47 : 65, header ? 73 : 85);
      pdf.setFont('helvetica', header ? 'bold' : 'normal');
      pdf.setFontSize(8);
      cellLines.forEach((lines, index) => pdf.text(lines, margin + index * colWidth + 1.5, y));
      y += rowHeight;
      pdf.setDrawColor(226, 232, 240);
      pdf.line(margin, y - 1, pageWidth - margin, y - 1);
    };
    drawRow(section.headers, true);
    section.rows.forEach(row => drawRow(row));
    y += 7;
  });
  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
};

function FinanceReportView({ workOrders, invoices, expenses, technicians, serviceTypes, formatIDR, todayStr }: any) {
  const currentWibYear = getCurrentWibYear();
  const [selectedYear, setSelectedYear] = useState(currentWibYear);
  const [selectedMonth, setSelectedMonth] = useState('all');
  const [techFilter, setTechFilter] = useState('all');
  const financialYears = getFinancialYears([
    ...workOrders.map((wo: any) => getWorkOrderDate(wo)),
    ...invoices.map((invoice: any) => getPaidIncomeDate(invoice)),
    ...expenses.map((expense: any) => expense.date)
  ]);
  useEffect(() => setSelectedYear(currentWibYear), [currentWibYear]);
  const periodLabel = `${selectedMonth === 'all' ? 'Semua Bulan' : FINANCIAL_MONTHS[Number(selectedMonth) - 1]} ${selectedYear}`;
  const inPeriodOrders = workOrders.filter((wo: any) => wo.status === 'Selesai' && financeDateMatchesYearMonth(getWorkOrderDate(wo), selectedYear, selectedMonth));
  const inPeriodInvoices = invoices.filter((invoice: any) => {
    const wo = workOrders.find((item: any) => item.id === invoice.woId);
    return wo?.status === 'Selesai' && financeDateMatchesYearMonth(getWorkOrderDate(wo), selectedYear, selectedMonth);
  });
  const filteredOrders = techFilter === 'all' ? inPeriodOrders : inPeriodOrders.filter((wo: any) => wo.technicianId === techFilter || wo.helperId === techFilter);
  const filteredWoIds = new Set(filteredOrders.map((wo: any) => wo.id));
  const filteredPeriodInvoices = inPeriodInvoices.filter((invoice: any) => techFilter === 'all' || filteredWoIds.has(invoice.woId));
  const paidInvoices = invoices.filter((invoice: any) => {
    const wo = workOrders.find((item: any) => item.id === invoice.woId);
    return wo?.status === 'Selesai' && invoice.status === 'Lunas' && financeDateMatchesYearMonth(getPaidIncomeDate(invoice), selectedYear, selectedMonth) && (techFilter === 'all' || filteredWoIds.has(invoice.woId));
  });
  const unpaidInvoices = filteredPeriodInvoices.filter((invoice: any) => ['Belum Lunas', 'Pending'].includes(invoice.status));
  const currentExpenses = expenses.filter((expense: any) => financeDateMatchesYearMonth(expense.date, selectedYear, selectedMonth) && (techFilter === 'all' || !expense.technicianId || expense.technicianId === techFilter));
  const income = paidInvoices.reduce((sum: number, invoice: any) => sum + (Number(invoice.total) || 0), 0);
  const expenseTotal = currentExpenses.reduce((sum: number, expense: any) => sum + (Number(expense.amount) || 0), 0);
  const profitDeductingExpenses = currentExpenses.filter((expense: any) => FINANCIAL_PROFIT_EXPENSE_CATEGORIES.includes(expense.category)).reduce((sum: number, expense: any) => sum + Number(expense.amount || 0), 0);
  const omzet = filteredPeriodInvoices.reduce((sum: number, invoice: any) => sum + (Number(invoice.total) || 0), 0);
  const unpaidServiceCount = unpaidInvoices.reduce((sum: number, invoice: any) => {
    const wo = workOrders.find((item: any) => item.id === invoice.woId);
    return sum + (wo ? Math.max(Array.isArray(wo.units) ? wo.units.length : 0, getWoServiceEntries(wo).length) : 0);
  }, 0);
  const popularServices = new Map<string, { count: number; total: number }>();
  filteredOrders.forEach((wo: any) => getWoServiceEntries(wo).forEach((entry: any) => {
    const current = popularServices.get(entry.name) || { count: 0, total: 0 };
    current.count += 1;
    current.total += entry.fee;
    popularServices.set(entry.name, current);
  }));
  const serviceRows = [...popularServices.entries()].map(([name, value]) => ({ name, ...value })).sort((a, b) => b.count - a.count);
  const totalServiceCount = Math.max(1, serviceRows.reduce((sum, item) => sum + item.count, 0));
  const cards = [
    ['Uang masuk', income, 'Invoice berstatus Lunas'],
    ['Laba bersih', income - profitDeductingExpenses, 'Uang masuk - biaya operasional, komisi, dan gaji'],
    ['Omzet', omzet, 'Invoice dari WO selesai'],
    ['Belum dibayar', unpaidInvoices.reduce((sum: number, invoice: any) => sum + Number(invoice.total || 0), 0), `${unpaidServiceCount} servis`],
    ['Pengeluaran', expenseTotal, 'Semua kategori pengeluaran'],
    ['Unit dikerjakan', filteredOrders.reduce((sum: number, wo: any) => sum + Math.max(Array.isArray(wo.units) ? wo.units.length : 1, 1), 0), 'Dari WO selesai']
  ];
  const selectedTechnician = technicians.find((tech: any) => tech.id === techFilter);
  const reportFilename = `laporan-keuangan-${selectedYear}-${selectedMonth === 'all' ? 'semua-bulan' : selectedMonth}`;
  const reportSummaryRows = [
    ['Periode', periodLabel],
    ['Filter teknisi', selectedTechnician ? selectedTechnician.name : 'Semua karyawan'],
    ...cards.map(([label, amount]) => [label, amount])
  ];
  const serviceExportRows = serviceRows.map(item => [item.name, item.count, Math.round(item.total)]);
  const expenseExportRows = currentExpenses.map((expense: any) => [
    expense.date, expense.description, expense.category, expense.paymentMethod, expense.recordedBy,
    expense.technicianId ? technicians.find((tech: any) => tech.id === expense.technicianId)?.name || 'Tidak ditemukan' : 'Umum',
    Number(expense.amount) || 0
  ]);
  const reportExportSections = [
    { title: 'Ringkasan Keuangan', rows: [['Metrik', 'Nilai'], ...reportSummaryRows] },
    { title: 'Jasa Terlaris', rows: [['Nama Jasa', 'Jumlah', 'Total Nominal (Rp)'], ...serviceExportRows] },
    { title: 'Rincian Pengeluaran', rows: [['Tanggal', 'Keterangan', 'Jenis', 'Dibayar Pakai', 'Dicatat Oleh', 'Terkait Teknisi/Karyawan', 'Nominal (Rp)'], ...expenseExportRows] }
  ];
  const reportPdfSections = [
    { title: 'Ringkasan Keuangan', headers: ['Metrik', 'Nilai'], rows: reportSummaryRows.map(([label, value]) => [label, typeof value === 'number' && label !== 'Unit dikerjakan' ? formatIDR(value) : String(value)]) },
    { title: 'Jasa Terlaris', headers: ['Nama Jasa', 'Jumlah', 'Total Nominal'], rows: serviceRows.map(item => [item.name, item.count, formatIDR(item.total)]) },
    { title: 'Rincian Pengeluaran', headers: ['Tanggal', 'Keterangan', 'Jenis', 'Dibayar', 'Dicatat Oleh', 'Terkait', 'Nominal'], rows: currentExpenses.map((expense: any) => [
      expense.date, expense.description, expense.category, expense.paymentMethod, expense.recordedBy,
      expense.technicianId ? technicians.find((tech: any) => tech.id === expense.technicianId)?.name || 'Tidak ditemukan' : 'Umum',
      formatIDR(expense.amount)
    ]) }
  ];
  return <div className="space-y-6">
    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
      <div><h2 className="text-xl font-bold text-slate-900">Laporan Keuangan</h2><p className="text-xs text-slate-500">Ringkasan pendapatan, laba, pengeluaran, dan jasa terlaris.</p></div>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Filter tahun" value={selectedYear} onChange={event => setSelectedYear(Number(event.target.value))} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold">{financialYears.map(year => <option key={year} value={year}>{year}</option>)}</select>
        <select aria-label="Filter bulan" value={selectedMonth} onChange={event => setSelectedMonth(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"><option value="all">Semua Bulan</option>{FINANCIAL_MONTHS.map((month, index) => <option key={month} value={String(index + 1).padStart(2, '0')}>{month}</option>)}</select>
        <select value={techFilter} onChange={event => setTechFilter(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"><option value="all">Semua karyawan</option>{technicians.map((tech: any) => <option key={tech.id} value={tech.id}>Teknisi: {tech.name}</option>)}</select>
        <button type="button" onClick={() => exportFinancePdf(`${reportFilename}.pdf`, 'Laporan Keuangan', `${periodLabel} · ${selectedTechnician?.name || 'Semua karyawan'}`, reportPdfSections)} className="rounded-xl border border-cyan-700 px-3 py-2 text-xs font-bold text-cyan-800 hover:bg-cyan-50">Export PDF</button>
        <button type="button" onClick={() => exportFinanceCsv(`${reportFilename}.csv`, reportExportSections)} className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800">Export Excel</button>
      </div>
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">{cards.map(([label, amount, hint]: any) => <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-xs font-bold text-slate-500">{label}</p><p className="mt-2 text-xl font-black text-slate-900">{label === 'Unit dikerjakan' ? amount : formatIDR(amount)}</p><p className="mt-1 text-[10px] text-slate-400">{hint}</p></div>)}</div>
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="font-bold text-slate-900">Jasa terlaris</h3>
      {serviceRows.length ? <div className="mt-4 space-y-4">{serviceRows.map(item => <div key={item.name} className="space-y-1.5">
        <div className="flex justify-between gap-3 text-xs"><span className="font-bold text-slate-800">{item.name}</span><span className="text-slate-500">{item.count} kali · {formatIDR(item.total)}</span></div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-cyan-500" style={{ width: `${Math.round(item.count / totalServiceCount * 100)}%` }} /></div>
      </div>)}</div> : <p className="mt-4 text-sm text-slate-400">Belum ada WO selesai pada periode ini.</p>}
    </section>
  </div>;
}

function ExpensesView({ expenses, setExpenses, technicians, currentUser, showToast, formatIDR, todayStr, isCloudLoaded }: any) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const currentWibYear = getCurrentWibYear();
  const [selectedYear, setSelectedYear] = useState(currentWibYear);
  const [selectedMonth, setSelectedMonth] = useState('all');
  const financialYears = getFinancialYears(expenses.map((expense: any) => expense.date));
  useEffect(() => setSelectedYear(currentWibYear), [currentWibYear]);
  const periodLabel = `${selectedMonth === 'all' ? 'Semua Bulan' : FINANCIAL_MONTHS[Number(selectedMonth) - 1]} ${selectedYear}`;
  const periodExpenses = expenses.filter((item: any) => financeDateMatchesYearMonth(item.date, selectedYear, selectedMonth));
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [form, setForm] = useState<any>({ date: todayStr, description: '', category: FINANCIAL_EXPENSE_CATEGORIES[0], paymentMethod: 'Cash', recordedBy: '', amount: 0, technicianId: '' });
  const openNew = () => { setEditing(null); setForm({ date: todayStr, description: '', category: FINANCIAL_EXPENSE_CATEGORIES[0], paymentMethod: 'Cash', recordedBy: currentUser?.name || '', amount: 0, technicianId: '' }); setShowForm(true); };
  const openEdit = (expense: any) => { setEditing(expense); setForm({ ...expense }); setShowForm(true); };
  const save = async (event: any) => {
    event.preventDefault();
    if (!isCloudLoaded) { showToast('Data cloud belum selesai dimuat.', 'error'); return; }
    if (!form.description.trim() || Number(form.amount) <= 0) { showToast('Keterangan dan nominal lebih dari Rp 0 wajib diisi.', 'error'); return; }
    const row = { ...form, id: editing?.id || generateUniqueTimestampId(expenses, 'EXP'), amount: Number(form.amount), recordedBy: currentUser?.name || form.recordedBy || 'User', technicianId: form.technicianId || '' };
    setExpenses(editing ? expenses.map((item: any) => item.id === editing.id ? row : item) : [row, ...expenses]);
    setEditing(null); setShowForm(false);
    showToast(editing ? 'Pengeluaran diperbarui.' : 'Pengeluaran ditambahkan.');
  };
  const remove = (expense: any) => {
    if (!isCloudLoaded) { showToast('Data cloud belum selesai dimuat.', 'error'); return; }
    setExpenses(expenses.filter((item: any) => item.id !== expense.id));
    showToast('Pengeluaran dihapus.');
  };
  const filtered = periodExpenses.filter((item: any) => (categoryFilter === 'all' || item.category === categoryFilter) && `${item.description} ${item.recordedBy}`.toLowerCase().includes(search.toLowerCase()));
  const totals = FINANCIAL_EXPENSE_CATEGORIES.map(category => [category, periodExpenses.filter((item: any) => item.category === category).reduce((sum: number, item: any) => sum + Number(item.amount || 0), 0)]);
  const labels: Record<string, string> = { 'Beli part & freon': 'Beli part & freon', 'Komisi teknisi': 'Komisi teknisi', 'Biaya operasional': 'Biaya operasional', 'Pinjaman karyawan': 'Pinjaman karyawan', 'Gaji / Bayar Helper': 'Gaji / Bayar Helper', 'Gaji Karyawan': 'Gaji Karyawan' };
  const getPersonLabel = (personId: string) => {
    const person = technicians.find((tech: any) => tech.id === personId);
    return person ? `${person.name} — ${person.roleType || person.specialty || 'Karyawan'}` : 'Umum';
  };
  const expenseExportRows = filtered.map((item: any) => [
    item.date, item.description, item.category, item.paymentMethod, item.recordedBy,
    getPersonLabel(item.technicianId), Number(item.amount) || 0
  ]);
  const exportFilteredExpensesExcel = () => exportFinanceCsv(`pengeluaran-${selectedYear}-${selectedMonth}`, [
    { title: `Pengeluaran · ${periodLabel} · Jenis: ${categoryFilter === 'all' ? 'Semua' : categoryFilter} · Pencarian: ${search || 'Tidak ada'}`, rows: [['Tanggal', 'Keterangan', 'Jenis', 'Dibayar Pakai', 'Dicatat Oleh', 'Terkait Teknisi/Karyawan', 'Nominal (Rp)'], ...expenseExportRows] }
  ]);
  const exportFilteredExpensesPdf = () => exportFinancePdf(`pengeluaran-${selectedYear}-${selectedMonth}.pdf`, 'Pengeluaran', `${periodLabel} · Jenis: ${categoryFilter === 'all' ? 'Semua' : categoryFilter} · Pencarian: ${search || 'Tidak ada'}`, [
    { title: 'Rincian Pengeluaran', headers: ['Tanggal', 'Keterangan', 'Jenis', 'Dibayar', 'Dicatat Oleh', 'Terkait', 'Nominal'], rows: filtered.map((item: any) => [item.date, item.description, item.category, item.paymentMethod, item.recordedBy, getPersonLabel(item.technicianId), formatIDR(item.amount)]) }
  ]);
  return <div className="space-y-6">
    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3"><div><h2 className="text-xl font-bold text-slate-900">Pengeluaran</h2><p className="text-xs text-slate-500">Catat transaksi kas keluar. Pinjaman karyawan tidak dihitung sebagai biaya laba.</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={exportFilteredExpensesPdf} className="rounded-xl border border-cyan-700 px-3 py-2.5 text-xs font-bold text-cyan-800 hover:bg-cyan-50">Export PDF</button><button type="button" onClick={exportFilteredExpensesExcel} className="rounded-xl bg-emerald-700 px-3 py-2.5 text-xs font-bold text-white hover:bg-emerald-800">Export Excel</button><button type="button" disabled={!isCloudLoaded} onClick={openNew} className="rounded-xl bg-cyan-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-50"><Plus className="mr-1 inline h-4 w-4"/>Tambah Pengeluaran</button></div></div>
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
      <div className="rounded-2xl bg-slate-900 p-4 text-white"><p className="text-xs text-slate-300">Semua Pengeluaran · {periodLabel}</p><p className="mt-2 text-lg font-black">{formatIDR(periodExpenses.reduce((sum: number, item: any) => sum + Number(item.amount || 0), 0))}</p></div>
      {totals.map(([category, amount]: any) => <div key={category} className="rounded-2xl border border-slate-200 bg-white p-4"><p className="text-xs font-bold text-slate-500">{labels[category]}</p><p className="mt-2 text-lg font-black text-slate-900">{formatIDR(amount)}</p><p className="mt-1 text-[10px] text-slate-400">{category === 'Pinjaman karyawan' ? 'Bukan biaya laba' : category === 'Beli part & freon' ? 'Modal part servis' : 'Mengurangi laba bersih'}</p></div>)}
    </div>
    <div className="flex flex-col gap-2 sm:flex-row"><select aria-label="Filter tahun" value={selectedYear} onChange={event => setSelectedYear(Number(event.target.value))} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs">{financialYears.map(year => <option key={year} value={year}>{year}</option>)}</select><select aria-label="Filter bulan" value={selectedMonth} onChange={event => setSelectedMonth(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"><option value="all">Semua Bulan</option>{FINANCIAL_MONTHS.map((month, index) => <option key={month} value={String(index + 1).padStart(2, '0')}>{month}</option>)}</select><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Cari keterangan / pencatat..." className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"/><select value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"><option value="all">Semua jenis</option>{FINANCIAL_EXPENSE_CATEGORIES.map(category => <option key={category}>{category}</option>)}</select></div>
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm"><table className="w-full min-w-[900px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{['Tanggal', 'Keterangan', 'Jenis', 'Dibayar pakai', 'Dicatat oleh', 'Nominal', 'Teknisi / Karyawan terkait', 'Aksi'].map(label => <th key={label} className="px-4 py-3 font-bold">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{filtered.map((item: any) => <tr key={item.id}><td className="px-4 py-3">{item.date}</td><td className="px-4 py-3 font-semibold">{item.description}</td><td className="px-4 py-3"><span className="rounded-full bg-cyan-50 px-2 py-1 font-bold text-cyan-800">{item.category}</span></td><td className="px-4 py-3">{item.paymentMethod}</td><td className="px-4 py-3">{item.recordedBy}</td><td className="px-4 py-3 font-bold">{formatIDR(item.amount)}</td><td className="px-4 py-3">{getPersonLabel(item.technicianId)}</td><td className="px-4 py-3"><div className="flex gap-2"><button type="button" disabled={!isCloudLoaded} onClick={() => openEdit(item)} className="rounded-lg bg-slate-100 p-2 text-slate-700 disabled:opacity-40"><Edit2 className="h-3.5 w-3.5"/></button><button type="button" disabled={!isCloudLoaded} onClick={() => remove(item)} className="rounded-lg bg-rose-50 p-2 text-rose-600 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5"/></button></div></td></tr>)}</tbody></table>{!filtered.length && <p className="p-8 text-center text-sm text-slate-400">Belum ada pengeluaran yang cocok.</p>}</div>
    {showForm ? <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"><form onSubmit={save} className="w-full max-w-lg space-y-3 rounded-3xl bg-white p-6 shadow-2xl"><div className="flex justify-between"><h3 className="text-lg font-black">{editing ? 'Edit Pengeluaran' : 'Tambah Pengeluaran'}</h3><button type="button" onClick={() => { setEditing(null); setShowForm(false); }}><XCircle/></button></div>
      <label className="block text-xs font-bold">Tanggal<input required type="date" value={form.date} onChange={event => setForm({ ...form, date: event.target.value })} className="mt-1 w-full rounded-xl border p-2.5"/></label>
      <label className="block text-xs font-bold">Keterangan<input required value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} className="mt-1 w-full rounded-xl border p-2.5"/></label>
      <div className="grid grid-cols-2 gap-3"><label className="text-xs font-bold">Jenis/Kategori<select value={form.category} onChange={event => setForm({ ...form, category: event.target.value })} className="mt-1 w-full rounded-xl border p-2.5">{FINANCIAL_EXPENSE_CATEGORIES.map(category => <option key={category}>{category}</option>)}</select></label><label className="text-xs font-bold">Dibayar pakai<select value={form.paymentMethod} onChange={event => setForm({ ...form, paymentMethod: event.target.value })} className="mt-1 w-full rounded-xl border p-2.5"><option>Cash</option><option>Transfer BCA</option></select></label></div>
      <div className="grid grid-cols-2 gap-3"><label className="text-xs font-bold">Nominal (Rp)<input required type="number" min="1" value={form.amount} onChange={event => setForm({ ...form, amount: Number(event.target.value) })} className="mt-1 w-full rounded-xl border p-2.5"/></label><label className="text-xs font-bold">Terkait Teknisi / Karyawan<select value={form.technicianId} onChange={event => setForm({ ...form, technicianId: event.target.value })} className="mt-1 w-full rounded-xl border p-2.5"><option value="">Umum</option>{technicians.map((person: any) => <option key={person.id} value={person.id}>{person.name} — {person.roleType || person.specialty || 'Karyawan'}</option>)}</select></label></div>
      <p className="text-xs text-slate-500">Dicatat oleh: <b>{currentUser?.name || 'User aktif'}</b></p><div className="flex justify-end gap-2"><button type="button" onClick={() => { setEditing(null); setShowForm(false); }} className="rounded-xl border px-4 py-2 text-xs font-bold">Batal</button><button type="submit" className="rounded-xl bg-cyan-600 px-4 py-2 text-xs font-bold text-white">Simpan</button></div></form></div> : null}
  </div>;
}

function TechnicianCommissionsView({ workOrders, invoices, technicians, serviceTypes, expenses, setExpenses, setWorkOrders, weeklyShares, setWeeklyShares, currentUser, showToast, formatIDR, todayStr, isCloudLoaded, setActiveTab }: any) {
  const [tab, setTab] = useState<'per_service' | 'weekly_profit_share'>('per_service');
  const [period, setPeriod] = useState('Bulan ini');
  const [weekOffset, setWeekOffset] = useState(0);
  const [expandedTech, setExpandedTech] = useState('');
  const range = getFinancialDateRange(period, todayStr);
  const techs = technicians.filter((tech: any) => `${tech.roleType || ''}`.includes('Teknisi') || tech.specialty === 'cuci' || tech.specialty === 'repair');
  const weekStartDate = parseFinancialDate(todayStr);
  const day = weekStartDate.getDay();
  weekStartDate.setDate(weekStartDate.getDate() + (day === 0 ? -6 : 1 - day) + weekOffset * 7);
  const weekEndDate = new Date(weekStartDate); weekEndDate.setDate(weekStartDate.getDate() + 6);
  const weekStart = dateKeyFromDate(weekStartDate);
  const weekEnd = dateKeyFromDate(weekEndDate);
  const weekKey = weekStart;
  const currentShare = weeklyShares.find((share: any) => share.weekStart === weekKey) || { weekStart: weekKey, helperSalary: 0, toolExpensesManual: 0, loanManual: 0, paid: false };
  const threez = techs.find((tech: any) => tech.commissionScheme === 'weekly_profit_share' || tech.name?.toLowerCase() === 'threez');
  const [dailyHelperDrafts, setDailyHelperDrafts] = useState<Record<string, { helperId: string; amount: number }>>({});
  const threezOrders = workOrders.filter((wo: any) => wo.status === 'Selesai' && wo.technicianId === threez?.id && financeDateInRange(getWorkOrderDate(wo), [weekStart, weekEnd]) && getInvoiceForWo(wo, invoices)?.status === 'Lunas');
  const helpers = technicians.filter((person: any) => `${person.roleType || ''}`.toLowerCase().includes('helper') || person.specialty === 'helper');
  const dailyWageRecords = Array.isArray(currentShare.dailyHelperWages) ? currentShare.dailyHelperWages : [];
  const daysInWeek = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(weekStartDate);
    date.setDate(weekStartDate.getDate() + index);
    const dateKey = dateKeyFromDate(date);
    const dayOrders = workOrders.filter((wo: any) => wo.technicianId === threez?.id && getWorkOrderDate(wo) === dateKey);
    const recordedForDay = dailyWageRecords.filter((row: any) => row.date === dateKey);
    const helperIds = [...new Set<string>([
      ...dayOrders.map((wo: any) => wo.helperId).filter(Boolean),
      ...recordedForDay.map((row: any) => row.helperId).filter(Boolean)
    ])];
    const rows = helperIds.length
      ? helperIds.map(helperId => ({ date: dateKey, helperId, key: `${dateKey}::${helperId}`, record: recordedForDay.find((row: any) => row.helperId === helperId) }))
      : [{ date: dateKey, helperId: dailyHelperDrafts[`${dateKey}::manual`]?.helperId || recordedForDay[0]?.helperId || '', key: `${dateKey}::manual`, record: recordedForDay[0] }];
    return { date: dateKey, dayName: date.toLocaleDateString('id-ID', { weekday: 'long' }), rows };
  });
  const threezIncome = threezOrders.reduce((sum: number, wo: any) => sum + Number(getInvoiceForWo(wo, invoices)?.total || 0), 0);
  const taggedThisWeek = expenses.filter((expense: any) => expense.technicianId === threez?.id && financeDateInRange(expense.date, [weekStart, weekEnd]));
  const autoTools = taggedThisWeek.filter((expense: any) => expense.category === 'Beli part & freon').reduce((sum: number, expense: any) => sum + Number(expense.amount || 0), 0);
  const autoLoan = taggedThisWeek.filter((expense: any) => expense.category === 'Pinjaman karyawan').reduce((sum: number, expense: any) => sum + Number(expense.amount || 0), 0);
  const dailyHelperTotal = dailyWageRecords.reduce((sum: number, row: any) => sum + (Number(row.amount) || 0), 0);
  const helperSalary = dailyWageRecords.length ? dailyHelperTotal : Number(currentShare.helperSalary || 0);
  const toolsTotal = autoTools + Number(currentShare.toolExpensesManual || 0);
  const loansTotal = autoLoan + Number(currentShare.loanManual || 0);
  const netShare = threezIncome - helperSalary - toolsTotal - loansTotal;
  const saveShare = (patch: any) => {
    if (!isCloudLoaded) { showToast('Data cloud belum selesai dimuat.', 'error'); return; }
    const updated = { ...currentShare, ...patch, weekStart: weekKey };
    setWeeklyShares(weeklyShares.some((item: any) => item.weekStart === weekKey) ? weeklyShares.map((item: any) => item.weekStart === weekKey ? updated : item) : [...weeklyShares, updated]);
  };
  const saveDailyHelperWage = (date: string, key: string, helperId: string, amount: number) => {
    if (!isCloudLoaded) { showToast('Data cloud belum selesai dimuat.', 'error'); return; }
    if (!helperId) { showToast('Pilih helper untuk mencatat gaji harian.', 'error'); return; }
    const wageKey = `${date}::${helperId}`;
    const existingWages = Array.isArray(currentShare.dailyHelperWages) ? currentShare.dailyHelperWages : [];
    const wage = { date, helperId, amount: Math.max(0, Number(amount) || 0), savedAt: new Date().toISOString() };
    const updatedWages = existingWages.some((row: any) => `${row.date}::${row.helperId}` === wageKey)
      ? existingWages.map((row: any) => `${row.date}::${row.helperId}` === wageKey ? wage : row)
      : [...existingWages, wage];
    const dailyTotal = updatedWages.reduce((sum: number, row: any) => sum + (Number(row.amount) || 0), 0);
    saveShare({ dailyHelperWages: updatedWages, helperSalary: dailyTotal });
    setDailyHelperDrafts(current => { const next = { ...current }; delete next[key]; delete next[`${date}::manual`]; return next; });
    showToast(`Gaji helper ${date} tersimpan.`);
  };
  const payWeeklyShare = async () => {
    if (!isCloudLoaded) { showToast('Data cloud belum selesai dimuat.', 'error'); return; }
    if (currentShare.paid) { showToast('Bagi hasil minggu ini sudah ditandai lunas.', 'error'); return; }
    const amount = Math.max(0, netShare / 2);
    const expense = { id: generateUniqueTimestampId(expenses, 'EXP'), date: weekEnd, description: `Bagi hasil mingguan Threez (${weekStart} s/d ${weekEnd})`, category: 'Komisi teknisi', paymentMethod: 'Transfer BCA', recordedBy: currentUser?.name || 'User aktif', amount, technicianId: threez?.id || '', weekStart };
    setExpenses([expense, ...expenses]);
    saveShare({ paid: true, paidAmount: amount, paidAt: todayStr });
    showToast(`Bagi hasil Threez ditandai lunas sebesar ${formatIDR(amount)}.`);
  };
  const rows = techs.filter((tech: any) => (tech.commissionScheme || (tech.name?.toLowerCase() === 'threez' ? 'weekly_profit_share' : 'per_service')) === 'per_service').map((tech: any) => {
    const jobs = workOrders.filter((wo: any) => wo.status === 'Selesai' && wo.technicianId === tech.id && financeDateInRange(getWorkOrderDate(wo), range) && getInvoiceForWo(wo, invoices)?.status === 'Lunas');
    const commissionJobs = jobs.map((wo: any) => ({ ...wo, commissionAmount: getServiceCommission(wo, serviceTypes) }));
    return { tech, jobs: commissionJobs, fee: jobs.reduce((sum: number, wo: any) => sum + Number(wo.serviceFee || 0), 0), total: commissionJobs.reduce((sum: number, wo: any) => sum + wo.commissionAmount, 0), paid: commissionJobs.filter((wo: any) => wo.commissionPaid).reduce((sum: number, wo: any) => sum + wo.commissionAmount, 0) };
  });
  const commissionExportRows = rows.map((row: any) => [
    row.tech.name, 'Per Jasa', row.jobs.length, Math.round(row.fee), Math.round(row.total), Math.round(row.paid), Math.round(row.total - row.paid)
  ]);
  const commissionHeaders = ['Teknisi', 'Aturan', 'Servis', 'Ongkos Jasa (Rp)', 'Komisi (Rp)', 'Dibayar (Rp)', 'Belum Dibayar (Rp)'];
  const commissionPeriodLabel = `${period} · ${range[0]} s/d ${range[1]}`;
  const helperWageExportRows = dailyWageRecords.map((record: any) => [
    record.date,
    technicians.find((person: any) => person.id === record.helperId)?.name || 'Helper tidak ditemukan',
    technicians.find((person: any) => person.id === record.helperId)?.roleType || 'Helper',
    Number(record.amount) || 0
  ]);
  const weeklySummaryExportRows = [
    ['Teknisi', threez?.name || 'Threez'],
    ['Periode', `${weekStart} s/d ${weekEnd}`],
    ['Total Pendapatan Lunas', Math.round(threezIncome)],
    ['Gaji Helper Harian', Math.round(helperSalary)],
    ['Belanja Alat (otomatis)', Math.round(autoTools)],
    ['Belanja Alat (manual)', Number(currentShare.toolExpensesManual || 0)],
    ['Total Belanja Alat', Math.round(toolsTotal)],
    ['Kasbon (otomatis)', Math.round(autoLoan)],
    ['Kasbon (manual)', Number(currentShare.loanManual || 0)],
    ['Total Kasbon', Math.round(loansTotal)],
    ['Nilai Bersih', Math.round(netShare)],
    ['Bagian Threez (50%)', Math.round(netShare / 2)],
    ['Bagian Pemilik (50%)', Math.round(netShare / 2)],
    ['Status Pembayaran', currentShare.paid ? 'Lunas' : 'Belum Lunas']
  ];
  const weeklyPdfSummaryRows = weeklySummaryExportRows.map(([label, value]) => [
    label,
    typeof value === 'number' ? formatIDR(value) : String(value)
  ]);
  const weeklyHelperRowsForPdf = helperWageExportRows.map(([date, name, role, amount]) => [date, name, role, formatIDR(Number(amount))]);
  const weeklyExportSections = [
    { title: `Slip Bagi Hasil Threez · ${weekStart} s/d ${weekEnd}`, rows: [['Rincian', 'Nilai (Rp)'], ...weeklySummaryExportRows] },
    { title: 'Rincian Gaji Helper Harian', rows: [['Tanggal', 'Nama Helper', 'Role', 'Gaji (Rp)'], ...helperWageExportRows] }
  ];
  const weeklyPdfSections = [
    { title: 'Ringkasan Bagi Hasil Mingguan', headers: ['Rincian', 'Nilai'], rows: weeklyPdfSummaryRows },
    { title: 'Rincian Gaji Helper Harian', headers: ['Tanggal', 'Nama Helper', 'Role', 'Gaji'], rows: weeklyHelperRowsForPdf }
  ];
  const payCommission = (row: any) => {
    if (!isCloudLoaded) { showToast('Data cloud belum selesai dimuat.', 'error'); return; }
    const unpaid = row.jobs.filter((wo: any) => !wo.commissionPaid);
    if (!unpaid.length) { showToast('Tidak ada komisi tertunggak untuk teknisi ini.', 'error'); return; }
    const amount = unpaid.reduce((sum: number, wo: any) => sum + wo.commissionAmount, 0);
    if (amount <= 0) { showToast('Nilai komisi WO belum diatur pada Master Jasa Layanan.', 'error'); return; }
    const unpaidIds = new Set(unpaid.map((wo: any) => wo.id));
    setWorkOrders(workOrders.map((wo: any) => unpaidIds.has(wo.id) ? { ...wo, commissionPaid: true, commissionPaidAt: todayStr } : wo));
    setExpenses([{ id: generateUniqueTimestampId(expenses, 'EXP'), date: todayStr, description: `Komisi teknisi ${row.tech.name} (${unpaid.length} WO)`, category: 'Komisi teknisi', paymentMethod: 'Cash', recordedBy: currentUser?.name || 'User aktif', amount, technicianId: row.tech.id }, ...expenses]);
    showToast(`Komisi ${row.tech.name} dibayar: ${formatIDR(amount)}.`);
  };
  return <div className="space-y-6">
    <div><h2 className="text-xl font-bold text-slate-900">Komisi Teknisi</h2><p className="text-xs text-slate-500">Rekap skema komisi per jasa dan bagi hasil mingguan.</p></div>
    <div className="flex flex-wrap gap-2 border-b border-slate-200"><button onClick={() => setTab('per_service')} className={`px-4 py-2 text-xs font-bold ${tab === 'per_service' ? 'border-b-2 border-cyan-600 text-cyan-700' : 'text-slate-500'}`}>Skema Per Jasa (Teknisi Umum)</button><button onClick={() => setTab('weekly_profit_share')} className={`px-4 py-2 text-xs font-bold ${tab === 'weekly_profit_share' ? 'border-b-2 border-cyan-600 text-cyan-700' : 'text-slate-500'}`}>Bagi Hasil Mingguan 50:50 (Threez)</button></div>
    {tab === 'per_service' ? <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap gap-2"><select value={period} onChange={event => setPeriod(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold">{FINANCIAL_PERIODS.map(item => <option key={item}>{item}</option>)}</select><button onClick={() => setActiveTab('services')} className="rounded-xl border border-cyan-300 bg-cyan-50 px-3 py-2 text-xs font-bold text-cyan-800">Atur komisi</button></div><div className="flex gap-2"><button type="button" onClick={() => exportFinancePdf(`komisi-per-jasa-${range[0]}-${range[1]}.pdf`, 'Komisi Teknisi · Per Jasa', commissionPeriodLabel, [{ title: 'Rekap Komisi Teknisi', headers: commissionHeaders, rows: commissionExportRows.map((row: any[]) => row.map((value, index) => index >= 3 ? formatIDR(Number(value)) : value)) }])} className="rounded-xl border border-cyan-700 px-3 py-2 text-xs font-bold text-cyan-800">Export PDF</button><button type="button" onClick={() => exportFinanceCsv(`komisi-per-jasa-${range[0]}-${range[1]}.csv`, [{ title: `Komisi Teknisi · ${commissionPeriodLabel}`, rows: [commissionHeaders, ...commissionExportRows] }])} className="rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white">Export Excel</button></div></div>
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white"><table className="w-full min-w-[1000px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr>{['Teknisi', 'Aturan', 'Servis', 'Ongkos jasa', 'Komisi', 'Dibayar', 'Belum dibayar', 'Aksi'].map(label => <th key={label} className="px-4 py-3 font-bold">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{rows.map((row: any) => <React.Fragment key={row.tech.id}><tr><td className="px-4 py-3 font-bold">{row.tech.name}</td><td className="px-4 py-3">Per Jasa</td><td className="px-4 py-3">{row.jobs.length}</td><td className="px-4 py-3">{formatIDR(row.fee)}</td><td className="px-4 py-3 font-bold">{formatIDR(row.total)}</td><td className="px-4 py-3 text-emerald-700">{formatIDR(row.paid)}</td><td className="px-4 py-3 text-amber-700">{formatIDR(row.total - row.paid)}</td><td className="px-4 py-3"><div className="flex gap-2"><button onClick={() => setExpandedTech(expandedTech === row.tech.id ? '' : row.tech.id)} className="rounded-lg bg-slate-100 px-2 py-1.5 font-bold">Rincian</button><button disabled={!isCloudLoaded || row.total <= row.paid} onClick={() => payCommission(row)} className="rounded-lg bg-cyan-600 px-2 py-1.5 font-bold text-white disabled:opacity-40">Bayar Komisi</button></div></td></tr>{expandedTech === row.tech.id && <tr><td colSpan={8} className="bg-slate-50 px-4 py-3"><div className="space-y-2">{row.jobs.map((wo: any) => <div key={wo.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-white p-3"><span>{wo.id} · {getWorkOrderDate(wo)} · {getWoServiceEntries(wo).map((entry: any) => entry.name).join(', ')}</span><span>{formatIDR(wo.commissionAmount)} · {wo.commissionPaid ? 'Dibayar' : 'Belum dibayar'}</span></div>)}</div></td></tr>}</React.Fragment>)}</tbody></table></div>
    </div> : <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-bold text-slate-900">Minggu {weekStart} s/d {weekEnd} · {threez?.name || 'Threez'}</h3><p className="text-xs text-slate-500">Senin sampai Minggu, hanya invoice Lunas dan WO selesai.</p></div><div className="flex flex-wrap gap-2"><button onClick={() => setWeekOffset(value => value - 1)} className="rounded-lg border px-3 py-2 text-xs font-bold">Minggu Sebelumnya</button><button onClick={() => setWeekOffset(0)} className="rounded-lg bg-cyan-700 px-3 py-2 text-xs font-bold text-white">Minggu Ini</button><button onClick={() => setWeekOffset(value => value + 1)} className="rounded-lg border px-3 py-2 text-xs font-bold">Minggu Berikutnya</button><button type="button" onClick={() => exportFinancePdf(`bagi-hasil-threez-${weekStart}.pdf`, 'Slip Bagi Hasil Mingguan', `Senin ${weekStart} s/d Minggu ${weekEnd} · ${threez?.name || 'Threez'}`, weeklyPdfSections)} className="rounded-lg border border-cyan-700 px-3 py-2 text-xs font-bold text-cyan-800">Export PDF</button><button type="button" onClick={() => exportFinanceCsv(`bagi-hasil-threez-${weekStart}.csv`, weeklyExportSections)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-bold text-white">Export Excel</button></div></div>
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div><h4 className="font-bold text-slate-900">Rekap Harian Gaji Helper Threez</h4><p className="text-[11px] text-slate-500">Helper dibaca dari WO Threez pada hari terkait. Jika tidak ada helper tercatat, pilih helper secara manual.</p></div>
        <div className="space-y-3">{daysInWeek.map(dayRow => <div key={dayRow.date} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
          <p className="mb-2 text-xs font-bold capitalize text-slate-700">{dayRow.dayName} · {dayRow.date}</p>
          <div className="space-y-2">{dayRow.rows.map((row: any) => {
            const draft = dailyHelperDrafts[row.key] || { helperId: row.helperId, amount: Number(row.record?.amount || 0) };
            const helper = helpers.find((person: any) => person.id === draft.helperId);
            return <div key={row.key} className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_180px_auto] sm:items-end">
              <div className="text-xs font-semibold text-slate-700">
                {row.helperId
                  ? <span>{helper?.name || 'Helper tidak ditemukan'} <span className="font-normal text-slate-500">({helper?.roleType || 'Helper'})</span></span>
                  : <label className="block">Helper manual<select disabled={!isCloudLoaded || currentShare.paid} value={draft.helperId} onChange={event => setDailyHelperDrafts(current => ({ ...current, [row.key]: { ...draft, helperId: event.target.value } }))} className="mt-1 w-full rounded-lg border bg-white p-2 font-normal"><option value="">Pilih Helper</option>{helpers.map((person: any) => <option key={person.id} value={person.id}>{person.name} — {person.roleType || 'Helper'}</option>)}</select></label>}
              </div>
              <label className="text-xs font-bold">Gaji harian (Rp)<input disabled={!isCloudLoaded || currentShare.paid} type="number" min="0" value={draft.amount} onChange={event => setDailyHelperDrafts(current => ({ ...current, [row.key]: { ...draft, amount: Number(event.target.value) } }))} className="mt-1 w-full rounded-lg border bg-white p-2 disabled:bg-slate-100"/></label>
              <button type="button" disabled={!isCloudLoaded || currentShare.paid || !draft.helperId} onClick={() => saveDailyHelperWage(dayRow.date, row.key, draft.helperId, draft.amount)} className="rounded-lg bg-cyan-700 px-3 py-2 text-xs font-bold text-white disabled:opacity-40">Simpan Harian</button>
            </div>;
          })}</div>
        </div>)}</div>
        <p className="text-right text-xs font-bold text-slate-700">Total gaji helper minggu ini: <span className="text-cyan-800">{formatIDR(helperSalary)}</span></p>
      </section>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3"><div className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">Total Pendapatan Lunas Threez</p><p className="mt-2 text-xl font-black">{formatIDR(threezIncome)}</p><p className="text-[10px] text-slate-400">{threezOrders.length} WO selesai</p></div><div className="rounded-2xl border bg-white p-4"><p className="text-xs text-slate-500">Gaji Helper Threez</p><p className="mt-2 text-xl font-black">{formatIDR(helperSalary)}</p><p className="text-[10px] text-slate-400">Total gaji helper yang tersimpan untuk minggu ini</p></div><label className="rounded-2xl border bg-white p-4 text-xs font-bold">Belanja Alat / Kebutuhan Kerja (Rp)<input disabled={!isCloudLoaded || currentShare.paid} type="number" min="0" value={toolsTotal} onChange={event => saveShare({ toolExpensesManual: Math.max(0, Number(event.target.value) - autoTools) })} className="mt-2 w-full rounded-lg border p-2.5 disabled:bg-slate-100"/><span className="mt-1 block font-normal text-slate-400">Termasuk otomatis dari Pengeluaran Threez: {formatIDR(autoTools)}</span></label><label className="rounded-2xl border bg-white p-4 text-xs font-bold">Kasbon Threez (Rp)<input disabled={!isCloudLoaded || currentShare.paid} type="number" min="0" value={loansTotal} onChange={event => saveShare({ loanManual: Math.max(0, Number(event.target.value) - autoLoan) })} className="mt-1 w-full rounded-lg border p-2.5 disabled:bg-slate-100"/><span className="mt-1 block font-normal text-slate-400">Termasuk otomatis dari pinjaman Threez: {formatIDR(autoLoan)}</span></label></div>
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3"><div className="rounded-xl bg-slate-900 p-4 text-white"><p className="text-xs text-slate-300">Nilai Bersih</p><p className="mt-2 text-lg font-black">{formatIDR(netShare)}</p><p className="mt-1 text-[10px] text-slate-400">Pendapatan - helper - belanja - kasbon</p></div><div className="rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">Bagian Threez (50%)</p><p className="mt-2 text-lg font-black">{formatIDR(netShare / 2)}</p></div><div className="rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">Bagian Pemilik (50%)</p><p className="mt-2 text-lg font-black">{formatIDR(netShare / 2)}</p></div><button disabled={!isCloudLoaded || currentShare.paid || !threez} onClick={payWeeklyShare} className="rounded-xl bg-emerald-600 p-4 text-sm font-black text-white disabled:opacity-40">{currentShare.paid ? `Lunas · ${formatIDR(currentShare.paidAmount || 0)}` : 'Bayar Bagi Hasil'}</button></div>
    </div>}
  </div>;
}

const isInternalChatRoomForUser = (roomId: string, userId: string) => {
  if (roomId === 'GROUP_COOLPRO') return true;
  if (!roomId.startsWith('DM_') || !userId) return false;
  return roomId.startsWith(`DM_${userId}_`) || roomId.endsWith(`_${userId}`);
};

function InternalChatView({ currentUser, technicians, messages, isCloudLoaded, showToast, selectedRoomId, setSelectedRoomId, onRoomOpened, onBackToRoomList, onBackToDashboard, isFieldUser }: any) {
  const [draft, setDraft] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const userId = String(currentUser?.id || currentUser?.username || '');
  const userName = currentUser?.name || currentUser?.username || 'Staf Coolpro';
  const userRole = getNormalizedRoleFromUser(currentUser).role;
  const groupRoomId = 'GROUP_COOLPRO';
  const teamMembers = useMemo(() => {
    const members = Array.isArray(technicians) ? technicians : [];
    return members.some((person: any) => String(person.id) === userId)
      ? members
      : [...members, { ...currentUser, id: userId, name: userName, roleType: userRole }];
  }, [technicians, currentUser, userId, userName, userRole]);
  const otherMembers = teamMembers.filter((person: any) => String(person.id) !== userId && person.id);
  const orderedMessages = [...messages].sort((a: InternalMessage, b: InternalMessage) => a.createdAt.localeCompare(b.createdAt));
  const activeMessages = selectedRoomId
    ? orderedMessages.filter((message: InternalMessage) => message.roomId === selectedRoomId)
    : [];
  const roomUnreadCount = (roomId: string) => messages.filter((message: InternalMessage) =>
    isInternalChatRoomForUser(message.roomId, userId)
      && message.roomId === roomId
      && String(message.senderId) !== userId
      && !message.readBy?.includes(userId)
  ).length;
  const roomLastMessage = (roomId: string) => [...messages]
    .filter((message: InternalMessage) => message.roomId === roomId)
    .sort((a: InternalMessage, b: InternalMessage) => b.createdAt.localeCompare(a.createdAt))[0];
  const getDirectRoomId = (otherUserId: string) => `DM_${[userId, String(otherUserId)].sort().join('_')}`;
  const selectedMember = selectedRoomId?.startsWith('DM_')
    ? otherMembers.find((person: any) => getDirectRoomId(person.id) === selectedRoomId)
    : null;
  const selectedTitle = selectedRoomId === groupRoomId
    ? 'Grup Tim Coolpro'
    : selectedMember?.name || 'Chat Pribadi';

  useEffect(() => {
    if (!selectedRoomId || !userId || !isCloudLoaded || !isInternalChatRoomForUser(selectedRoomId, userId)) return;
    const unreadMessages = activeMessages.filter((message: InternalMessage) =>
      isInternalChatRoomForUser(message.roomId, userId)
        && String(message.senderId) !== userId
        && !message.readBy?.includes(userId)
    );
    if (unreadMessages.length) {
      void Promise.all(unreadMessages.map((message: InternalMessage) => markInternalMessageRead(message.id, userId)))
        .catch((error) => {
          console.error('Gagal menandai pesan chat sebagai dibaca:', error);
          showToast('Status pesan dibaca gagal disinkronkan ke Firebase.', 'error');
        });
    }
  }, [selectedRoomId, activeMessages, userId, isCloudLoaded, showToast]);

  const handleSend = async () => {
    const text = draft.trim();
    if (!isCloudLoaded) {
      showToast('Data cloud belum selesai dimuat. Pesan belum dikirim.', 'error');
      return;
    }
    if (!userId || !selectedRoomId || (!text && !imageUrl)) {
      if (!userId) showToast('Identitas pengguna tidak ditemukan. Silakan login kembali.', 'error');
      return;
    }
    const id = typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `msg-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const message: InternalMessage = {
      id,
      roomId: selectedRoomId,
      senderId: userId,
      senderName: userName,
      senderRole: userRole,
      text,
      ...(imageUrl ? { imageUrl } : {}),
      createdAt: new Date().toISOString(),
      readBy: [userId]
    };
    setIsSending(true);
    try {
      await sendInternalMessage(message);
      setDraft('');
      setImageUrl('');
    } catch (error) {
      console.error('Gagal mengirim pesan chat internal:', error);
      showToast(error instanceof Error ? `Pesan gagal dikirim: ${error.message}` : 'Pesan gagal dikirim ke Firebase.', 'error');
    } finally {
      setIsSending(false);
    }
  };

  const handlePhotoSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setIsCompressing(true);
    try {
      setImageUrl(await compressPhotoToDataUrl(file));
    } catch (error) {
      console.error('Gagal mengompres foto chat:', error);
      showToast(error instanceof Error ? error.message : 'Foto gagal dikompres.', 'error');
    } finally {
      input.value = '';
      setIsCompressing(false);
    }
  };

  const openRoom = (roomId: string) => {
    setSelectedRoomId(roomId);
    onRoomOpened?.();
  };
  const renderRoomButton = (roomId: string, title: string, subtitle: string, initials: string) => {
    const lastMessage = roomLastMessage(roomId);
    const unread = roomUnreadCount(roomId);
    return (
      <button key={roomId} type="button" onClick={() => openRoom(roomId)} className={`flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-left hover:bg-cyan-50 ${selectedRoomId === roomId ? 'bg-cyan-50' : 'bg-white'}`}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-cyan-100 text-sm font-black text-cyan-800">{initials}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-bold text-slate-900">{title}</span>{unread > 0 && <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-black text-white">{unread}</span>}</span>
          <span className="block truncate text-[11px] text-slate-500">{lastMessage ? (lastMessage.imageUrl ? '📷 Foto' : lastMessage.text || 'Pesan') : subtitle}</span>
        </span>
      </button>
    );
  };

  return (
    <section className="flex min-h-[min(720px,calc(100vh-180px))] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <aside className={`w-full shrink-0 flex-col border-r border-slate-200 md:flex md:w-80 ${selectedRoomId ? 'hidden' : 'flex'}`}>
        <div className="border-b border-slate-200 p-4">
          {isFieldUser && <button type="button" onClick={onBackToDashboard} className="mb-2 inline-flex items-center gap-1 text-xs font-bold text-cyan-800 hover:text-cyan-600"><ChevronLeft className="h-4 w-4"/>Dashboard</button>}
          <h2 className="text-lg font-black text-slate-900">Chat Internal</h2><p className="text-[11px] text-slate-500">Percakapan tim Coolpro tersinkron langsung.</p>
        </div>
        <div className="overflow-y-auto">
          {renderRoomButton(groupRoomId, 'Grup Tim Coolpro', 'Semua Admin & Teknisi', 'CP')}
          <p className="px-4 pb-2 pt-4 text-[10px] font-black uppercase tracking-wider text-slate-400">Chat Pribadi</p>
          {otherMembers.map((person: any) => renderRoomButton(
            getDirectRoomId(person.id),
            person.name || person.username || 'Pengguna',
            person.roleType || person.role || 'Staf',
            String(person.name || 'U').split(/\s+/).slice(0, 2).map((part: string) => part[0]).join('').toUpperCase()
          ))}
          {!otherMembers.length && <p className="px-4 py-3 text-xs text-slate-500">Belum ada pengguna lain di Master Teknisi & Karyawan.</p>}
        </div>
      </aside>
      <div className={`min-w-0 flex-1 flex-col ${selectedRoomId ? 'flex' : 'hidden md:flex'}`}>
        {selectedRoomId ? <>
          <header className="flex items-center gap-3 border-b border-slate-200 px-3 py-3 sm:px-5">
            <button type="button" onClick={onBackToRoomList} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 md:hidden" aria-label="Kembali ke daftar chat"><ChevronLeft className="h-5 w-5"/></button>
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-cyan-100 text-xs font-black text-cyan-800">{selectedRoomId === groupRoomId ? 'CP' : selectedTitle.split(/\s+/).slice(0, 2).map((part: string) => part[0]).join('').toUpperCase()}</span>
            <div><h3 className="text-sm font-black text-slate-900">{selectedTitle}</h3><p className="text-[10px] text-slate-500">{selectedRoomId === groupRoomId ? 'Grup semua tim' : selectedMember?.roleType || selectedMember?.role || 'Chat pribadi'}</p></div>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-3 sm:p-5">
            {!activeMessages.length && <div className="mt-10 text-center text-xs text-slate-400">Belum ada pesan. Mulai percakapan sekarang.</div>}
            {activeMessages.map((message: InternalMessage) => {
              const ownMessage = message.senderId === userId;
              const time = new Date(message.createdAt).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });
              return <div key={message.id} className={`flex ${ownMessage ? 'justify-end' : 'justify-start'}`}>
                <article className={`max-w-[85%] rounded-2xl px-3 py-2 shadow-sm sm:max-w-[75%] ${ownMessage ? 'rounded-br-sm bg-cyan-700 text-white' : 'rounded-bl-sm border border-slate-200 bg-white text-slate-800'}`}>
                  {!ownMessage && <p className="mb-1 text-[10px] font-black text-cyan-800">{message.senderName} · {message.senderRole}</p>}
                  {message.imageUrl && <a href={message.imageUrl} target="_blank" rel="noreferrer"><img src={message.imageUrl} alt="Foto lapangan" className="mb-2 max-h-64 rounded-lg object-cover"/></a>}
                  {message.text && <p className="whitespace-pre-wrap break-words text-sm">{message.text}</p>}
                  <p className={`mt-1 text-right text-[9px] ${ownMessage ? 'text-cyan-100' : 'text-slate-400'}`}>{time} WIB</p>
                </article>
              </div>;
            })}
          </div>
          <div className="border-t border-slate-200 bg-white p-3 sm:p-4">
            {imageUrl && <div className="mb-2 flex items-center gap-2"><img src={imageUrl} alt="Lampiran siap dikirim" className="h-14 w-14 rounded-lg object-cover"/><button type="button" onClick={() => setImageUrl('')} className="text-xs font-bold text-rose-600">Hapus foto</button></div>}
            <div className="flex items-end gap-2">
              <label className={`cursor-pointer rounded-xl border border-slate-300 p-2.5 text-slate-600 hover:bg-slate-50 ${isCompressing ? 'opacity-50' : ''}`} title="Lampirkan foto">
                <Camera className="h-5 w-5"/><input type="file" accept="image/*" capture="environment" disabled={!isCloudLoaded || isCompressing} onChange={handlePhotoSelect} className="hidden"/>
              </label>
              <textarea value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void handleSend(); }
              }} placeholder="Tulis pesan..." rows={1} className="max-h-28 min-h-11 flex-1 resize-y rounded-xl border border-slate-300 px-3 py-2.5 text-sm focus:border-cyan-500 focus:outline-none" />
              <button type="button" onClick={() => void handleSend()} disabled={!isCloudLoaded || isSending || isCompressing || (!draft.trim() && !imageUrl)} className="rounded-xl bg-cyan-700 p-3 text-white hover:bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-50" aria-label="Kirim pesan"><Send className="h-4 w-4"/></button>
            </div>
            {!isCloudLoaded && <p className="mt-2 text-[10px] font-semibold text-amber-700">Menunggu data Firebase siap sebelum chat dapat digunakan.</p>}
          </div>
        </> : <div className="hidden h-full items-center justify-center text-sm text-slate-400 md:flex">Pilih obrolan untuk mulai mengirim pesan.</div>}
      </div>
    </section>
  );
}

// ==========================================
// MAIN APP COMPONENT
// ==========================================
export default function App() {
  const [installPrompt, setInstallPrompt] = useState<any>(null);

  useEffect(() => {
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
  }, []);

  // 1. Persistent Authentication & Role State
  const [currentUser, setCurrentUser] = useState<any>(() => {
    try {
      if (new URLSearchParams(window.location.search).has('invite')) {
        localStorage.removeItem('coolpro_auth_user');
        return null;
      }
      const saved = localStorage.getItem('coolpro_auth_user');
      if (saved) {
        return JSON.parse(saved);
      }
    } catch (e) {
      console.warn(e);
    }
    return null;
  });

  const initialAuth = currentUser ? getNormalizedRoleFromUser(currentUser) : null;
  const [role, setRole] = useState(initialAuth?.role || 'Manager');
  const [activeTab, setActiveTab] = useState(initialAuth?.defaultTab || 'dashboard');
  const [pendingScheduleCreate, setPendingScheduleCreate] = useState<any>(null);
  const [pendingScheduleOpenWO, setPendingScheduleOpenWO] = useState<any>(null);
  const [selectedTechMobile, setSelectedTechMobile] = useState(initialAuth?.techId || 'TECH-01');
  const [selectedHelperMobile, setSelectedHelperMobile] = useState(initialAuth?.helperId || 'HELP-01');
  const [showSwitchAccountModal, setShowSwitchAccountModal] = useState(false);

  const [lastSavedTime, setLastSavedTime] = useState('');
  const [serviceTypes, setServiceTypes] = useState<any[]>(INITIAL_SERVICE_TYPES);
  const [technicians, setTechnicians] = useState<any[]>(INITIAL_TECHNICIANS);
  const [customers, setCustomers] = useState<any[]>(INITIAL_CUSTOMERS);
  const [units, setUnits] = useState<any[]>(INITIAL_UNITS);
  const [inventory, setInventory] = useState<any[]>(INITIAL_INVENTORY);
  const [workOrders, setWorkOrders] = useState<any[]>(INITIAL_WORK_ORDERS);
  const [invoices, setInvoices] = useState<any[]>(INITIAL_INVOICES);
  const [whatsappTemplates, setWhatsappTemplates] = useState<any[]>(INITIAL_WHATSAPP_TEMPLATES);
  const [companySettings, setCompanySettings] = useState<any>(INITIAL_COMPANY_SETTINGS);
  const [discounts, setDiscounts] = useState<any[]>(INITIAL_DISCOUNTS);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [weeklyShares, setWeeklyShares] = useState<any[]>([]);

  // Calendar date tracker: only triggers a root update if the date rolls over at midnight
  // (Seconds tick locally inside <LiveClockTime /> so the entire app never re-renders every second!)
  const [todayDateKey, setTodayDateKey] = useState<string>(() => WIB_DATE_FORMATTER.format(new Date()));

  useEffect(() => {
    const timer = setInterval(() => {
      const nextDateKey = WIB_DATE_FORMATTER.format(new Date());
      setTodayDateKey(prev => (prev === nextDateKey ? prev : nextDateKey));
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const systemDateInfo = useMemo(
    () => getSystemDateTime(companySettings),
    [companySettings, todayDateKey]
  );
  const todayStr = systemDateInfo.dateStr;

  // Keep latest slices available to explicit save/backup actions.
  const latestDataRef = useRef<any>({});
  latestDataRef.current = {
    serviceTypes,
    technicians,
    customers,
    units,
    inventory,
    workOrders,
    invoices,
    whatsappTemplates,
    companySettings,
    discounts,
    expenses,
    weeklyShares
  };

  const [isCloudLoaded, setIsCloudLoaded] = useState(false);
  const [cloudErrors, setCloudErrors] = useState<Record<string, string>>({});
  const cloudError = Object.values(cloudErrors)[0] ?? null;
  const lastSyncedDataRef = useRef<Record<string, string>>({});
  const [internalMessages, setInternalMessages] = useState<InternalMessage[]>([]);
  const [technicianLocations, setTechnicianLocations] = useState<TechnicianLocation[]>([]);
  const [selectedChatRoomId, setSelectedChatRoomId] = useState<string | null>(null);
  const [locationWarning, setLocationWarning] = useState('');
  const lastLocationUpdateRef = useRef(0);
  const technicianLocationsRef = useRef<TechnicianLocation[]>([]);
  technicianLocationsRef.current = technicianLocations;
  const currentChatUserId = String(currentUser?.id || currentUser?.username || '');
  const isFieldMobileUser = role === 'Teknisi' || role === 'Helper';
  const fieldDashboardTab = role === 'Helper' ? 'helper_mobile' : 'tech_mobile';
  const internalUnreadCount = internalMessages.filter(message =>
    isInternalChatRoomForUser(message.roomId, currentChatUserId)
      && String(message.senderId) !== currentChatUserId
      && !message.readBy?.includes(currentChatUserId)
  ).length;

  useEffect(() => {
    if (!isFieldMobileUser) return;
    window.history.pushState({ coolproTechNav: 'dashboard' }, '');
  }, [isFieldMobileUser]);

  useEffect(() => {
    if (!isFieldMobileUser) return;
    const handleFieldNavigationBack = () => {
      if (activeTab === 'internal_chat' && selectedChatRoomId) {
        setSelectedChatRoomId(null);
        return;
      }
      if (activeTab === 'internal_chat') {
        setSelectedChatRoomId(null);
        setActiveTab(fieldDashboardTab);
      }
      if (activeTab === 'tech_maps') setActiveTab(fieldDashboardTab);
      window.history.pushState({ coolproTechNav: 'dashboard' }, '');
    };
    window.addEventListener('popstate', handleFieldNavigationBack);
    return () => window.removeEventListener('popstate', handleFieldNavigationBack);
  }, [isFieldMobileUser, activeTab, selectedChatRoomId, fieldDashboardTab]);

  const openFieldChat = () => {
    if (activeTab !== 'internal_chat') window.history.pushState({ coolproTechNav: 'chat-list' }, '');
    setSelectedChatRoomId(null);
    setActiveTab('internal_chat');
  };
  const openFieldMaps = () => {
    if (activeTab !== 'tech_maps') window.history.pushState({ coolproTechNav: 'maps' }, '');
    setActiveTab('tech_maps');
  };
  const returnToFieldDashboard = () => {
    setSelectedChatRoomId(null);
    setActiveTab(fieldDashboardTab);
    window.history.replaceState({ coolproTechNav: 'dashboard' }, '');
  };
  const openFieldChatRoom = () => {
    window.history.pushState({ coolproTechNav: 'chat-room' }, '');
  };
  const returnToFieldChatList = () => {
    if (isFieldMobileUser) {
      window.history.back();
      return;
    }
    setSelectedChatRoomId(null);
  };

  useEffect(() => {
    if (!isCloudLoaded || !currentUser) {
      setInternalMessages([]);
      setTechnicianLocations([]);
      return;
    }
    return subscribeInternalMessages((messages) => {
      setInternalMessages(messages);
      setCloudErrors(current => {
        if (!current.internal_messages) return current;
        const next = { ...current };
        delete next.internal_messages;
        return next;
      });
    }, (error) => {
      console.error('Gagal menerima pesan chat internal dari Firebase:', error);
      setCloudErrors(current => ({ ...current, internal_messages: error.message }));
    });
  }, [isCloudLoaded, currentUser?.id, currentUser?.username]);

  useEffect(() => {
    if (!isCloudLoaded) {
      setTechnicianLocations([]);
      return;
    }
    return subscribeTechnicianLocations((locations) => {
      setTechnicianLocations(locations);
      setCloudErrors(current => {
        if (!current.technician_locations) return current;
        const next = { ...current };
        delete next.technician_locations;
        return next;
      });
    }, (error) => {
      console.error('Gagal menerima lokasi teknisi dari Firebase:', error);
      setCloudErrors(current => ({ ...current, technician_locations: error.message }));
    });
  }, [isCloudLoaded]);

  const saveAllToStorage = useCallback(async (customPayload?: any) => {
    if (!isCloudLoaded) return false;
    try {
      const latest = latestDataRef.current;
      const collections = {
        coolpro_servicetypes: customPayload?.serviceTypes ?? latest.serviceTypes,
        coolpro_technicians: customPayload?.technicians ?? latest.technicians,
        coolpro_customers: customPayload?.customers ?? latest.customers,
        coolpro_units: customPayload?.units ?? latest.units,
        coolpro_inventory: customPayload?.inventory ?? latest.inventory,
        coolpro_workorders: customPayload?.workOrders ?? latest.workOrders,
        coolpro_invoices: customPayload?.invoices ?? latest.invoices,
        coolpro_whatsapp_templates: customPayload?.whatsappTemplates ?? latest.whatsappTemplates,
        coolpro_settings: customPayload?.companySettings ?? latest.companySettings,
        coolpro_discounts: customPayload?.discounts ?? latest.discounts,
        coolpro_expenses: customPayload?.expenses ?? latest.expenses,
        coolpro_weekly_profit_shares: customPayload?.weeklyShares ?? latest.weeklyShares
      };
      await Promise.all(Object.entries(collections).map(([key, value]) => saveFirebaseCollection(key, value)));
      const now = new Date();
      const timeLabel = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')} WIB`;
      setLastSavedTime(timeLabel);
      setCloudErrors({});
      return true;
    } catch (e) {
      console.error('Save to Firestore failed:', e);
      setCloudErrors(current => ({ ...current, saveAll: e instanceof Error ? e.message : String(e) }));
      return false;
    }
  }, [isCloudLoaded]);

  // Automatically generate & synchronize official invoices whenever Work Orders are completed or updated
  useEffect(() => {
    const { updatedInvoices, changed } = syncAllCompletedWoInvoices(workOrders, invoices, todayStr);
    if (changed) {
      setInvoices(updatedInvoices);
    }
  }, [workOrders, todayStr]);

  const persistSlice = async (key: string, value: any) => {
    if (!isCloudLoaded) return;
    const serialized = JSON.stringify(value);
    if (lastSyncedDataRef.current[key] === serialized) return;
    try {
      await saveFirebaseCollection(key, value);
      lastSyncedDataRef.current[key] = serialized;
      const now = new Date();
      const timeLabel = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')} WIB`;
      setLastSavedTime(timeLabel);
      setCloudErrors(current => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    } catch (error) {
      delete lastSyncedDataRef.current[key];
      console.error(`Save ${key} to Firestore failed:`, error);
      const message = error instanceof Error ? error.message : String(error);
      setCloudErrors(current => ({ ...current, [key]: message }));
      showToast(`Gagal menyimpan ${key.replace('coolpro_', '')}: ${message}`, 'error');
    }
  };

  const saveWorkOrdersToCloud = useCallback(async (updatedWos: any[]) => {
    if (!isCloudLoaded) throw new Error('Data cloud belum selesai dimuat; Work Order belum disimpan.');
    try {
      await saveFirebaseCollection('coolpro_workorders', updatedWos);
      lastSyncedDataRef.current.coolpro_workorders = JSON.stringify(updatedWos);
      const now = new Date();
      setLastSavedTime(`${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')} WIB`);
      setCloudErrors(current => {
        const next = { ...current };
        delete next.coolpro_workorders;
        return next;
      });
    } catch (error) {
      setCloudErrors(current => ({ ...current, coolpro_workorders: error instanceof Error ? error.message : String(error) }));
      throw error;
    }
  }, [isCloudLoaded]);

  useEffect(() => { void persistSlice('coolpro_servicetypes', serviceTypes); }, [serviceTypes, isCloudLoaded]);
  useEffect(() => { void persistSlice('coolpro_technicians', technicians); }, [technicians, isCloudLoaded]);
  useEffect(() => { void persistSlice('coolpro_customers', customers); }, [customers, isCloudLoaded]);
  useEffect(() => { void persistSlice('coolpro_units', units); }, [units, isCloudLoaded]);
  useEffect(() => { void persistSlice('coolpro_inventory', inventory); }, [inventory, isCloudLoaded]);
  useEffect(() => { void persistSlice('coolpro_workorders', workOrders); }, [workOrders, isCloudLoaded]);
  useEffect(() => { void persistSlice('coolpro_invoices', invoices); }, [invoices, isCloudLoaded]);
  useEffect(() => { void persistSlice('coolpro_whatsapp_templates', whatsappTemplates); }, [whatsappTemplates, isCloudLoaded]);
  useEffect(() => { void persistSlice('coolpro_settings', companySettings); }, [companySettings, isCloudLoaded]);
  useEffect(() => { void persistSlice('coolpro_discounts', discounts); }, [discounts, isCloudLoaded]);
  useEffect(() => { void persistSlice('coolpro_expenses', expenses); }, [expenses, isCloudLoaded]);
  useEffect(() => { void persistSlice('coolpro_weekly_profit_shares', weeklyShares); }, [weeklyShares, isCloudLoaded]);

  // Best-effort Firestore flush when the browser page is closed or refreshed.
  useEffect(() => {
    const handleBeforeUnload = () => {
      void saveAllToStorage();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
    };
  }, [saveAllToStorage]);

  const [toast, setToast] = useState<any>(null);
  const toastTimerRef = useRef<any>(null);
  const showToast = useCallback((message: string, type = 'success') => {
    setToast({ message, type });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const updateCurrentGpsLocation = useCallback(async () => {
    if (!isCloudLoaded || !isFieldMobileUser) return false;
    const technician = technicians.find((item: any) => String(item.id) === String(currentUser?.id));
    if (!technician) {
      setLocationWarning('Akun aktif tidak ditemukan di Master Teknisi. Lokasi GPS tidak dapat dibagikan.');
      return false;
    }
    if (!navigator.geolocation) {
      setLocationWarning('GPS tidak tersedia pada perangkat ini. Mohon aktifkan layanan lokasi agar posisi tim dapat terpantau otomatis.');
      return false;
    }
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 20000,
          maximumAge: 0
        });
      });
      const location: TechnicianLocation = {
        technicianId: String(technician.id),
        name: technician.name || currentUser?.name || 'Teknisi',
        roleType: technician.roleType || getNormalizedRoleFromUser(currentUser).role,
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        accuracy: position.coords.accuracy,
        updatedAt: new Date().toISOString(),
        isSharing: true
      };
      await saveTechnicianLocation(location);
      lastLocationUpdateRef.current = Date.now();
      setLocationWarning('');
      return true;
    } catch (error) {
      console.error('Gagal memperbarui lokasi GPS teknisi:', error);
      const isGeolocationError = typeof error === 'object' && error !== null && 'code' in error;
      const isPermissionDenied = isGeolocationError && error.code === 1;
      setLocationWarning(isPermissionDenied
        ? 'Izin lokasi belum aktif. Mohon izinkan akses lokasi (GPS) pada browser/HP Anda agar posisi tim dapat terpantau otomatis.'
        : 'Lokasi GPS tidak tersedia saat ini. Periksa layanan lokasi dan izin browser/HP; sistem akan mencoba kembali otomatis.');
      return false;
    }
  }, [isCloudLoaded, isFieldMobileUser, technicians, currentUser?.id, currentUser?.name]);

  useEffect(() => {
    if (!isFieldMobileUser || !isCloudLoaded || !currentUser?.id) {
      setLocationWarning('');
      return;
    }
    lastLocationUpdateRef.current = 0;
    void updateCurrentGpsLocation();
    const intervalMs = 10 * 60 * 1000;
    const timer = window.setInterval(() => {
      void updateCurrentGpsLocation();
    }, intervalMs);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastLocationUpdateRef.current >= intervalMs) {
        void updateCurrentGpsLocation();
      }
    };
    let permissionStatus: PermissionStatus | null = null;
    let effectDisposed = false;
    const handlePermissionChange = () => {
      if (permissionStatus?.state === 'granted') void updateCurrentGpsLocation();
      else if (permissionStatus?.state === 'denied') {
        setLocationWarning('Izin lokasi belum aktif. Mohon izinkan akses lokasi (GPS) pada browser/HP Anda agar posisi tim dapat terpantau otomatis.');
      }
    };
    if (navigator.permissions?.query) {
      void navigator.permissions.query({ name: 'geolocation' }).then(status => {
        if (effectDisposed) return;
        permissionStatus = status;
        status.addEventListener('change', handlePermissionChange);
        handlePermissionChange();
      }).catch(error => {
        console.warn('Status izin GPS tidak dapat dipantau:', error);
      });
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      effectDisposed = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      permissionStatus?.removeEventListener('change', handlePermissionChange);
    };
  }, [isFieldMobileUser, isCloudLoaded, currentUser?.id, updateCurrentGpsLocation]);

  useEffect(() => {
    const activeTechnicianId = String(currentUser?.id || '');
    return () => {
      const lastLocation = technicianLocationsRef.current.find(location => String(location.technicianId) === activeTechnicianId);
      if (isFieldMobileUser && lastLocation?.isSharing) {
        void saveTechnicianLocation({ ...lastLocation, isSharing: false }).catch(error => {
          console.error('Gagal menghentikan berbagi lokasi saat sesi berakhir:', error);
        });
      }
    };
  }, [isFieldMobileUser, currentUser?.id]);

  useEffect(() => {
    let active = true;
    const sliceForKey: Record<string, string> = {
      coolpro_servicetypes: 'serviceTypes',
      coolpro_technicians: 'technicians',
      coolpro_customers: 'customers',
      coolpro_units: 'units',
      coolpro_inventory: 'inventory',
      coolpro_workorders: 'workOrders',
      coolpro_invoices: 'invoices',
      coolpro_whatsapp_templates: 'whatsappTemplates',
      coolpro_settings: 'companySettings',
      coolpro_discounts: 'discounts',
      coolpro_expenses: 'expenses',
      coolpro_weekly_profit_shares: 'weeklyShares'
    };
    const applyCloudCollection = (key: string, value: unknown | null) => {
      if (value === null) {
        const slice = sliceForKey[key];
        if (slice) lastSyncedDataRef.current[key] = JSON.stringify(latestDataRef.current[slice]);
        return;
      }

      lastSyncedDataRef.current[key] = JSON.stringify(value);
      switch (key) {
        case 'coolpro_servicetypes':
          if (Array.isArray(value)) {
            const seededCommissions: Record<string, number> = { 'Coolpro Basic': 25000, 'Coolpro Clean': 35000, 'Coolpro Full': 50000 };
            const normalized = value.map((service: any) => ({
              ...service,
              commissionType: service.commissionType ?? 'fixed',
              commissionValue: service.commissionValue ?? seededCommissions[service.name] ?? 0
            }));
            setServiceTypes(sanitizeUniqueIds(normalized, 'SRV', 2));
          }
          break;
        case 'coolpro_technicians':
          if (Array.isArray(value)) setTechnicians(sanitizeUniqueIds(value.map((tech: any) => ({
            ...tech,
            commissionScheme: tech.commissionScheme ?? (tech.name?.trim().toLowerCase() === 'threez' ? 'weekly_profit_share' : 'per_service')
          })), 'TECH', 2));
          break;
        case 'coolpro_customers':
          if (Array.isArray(value)) setCustomers(sanitizeUniqueIds(value, 'CUST', 3));
          break;
        case 'coolpro_units':
          if (Array.isArray(value)) setUnits(sanitizeUniqueIds(value, 'UNIT', 3));
          break;
        case 'coolpro_inventory':
          if (Array.isArray(value)) setInventory(sanitizeUniqueIds(value, 'PART', 3));
          break;
        case 'coolpro_workorders':
          if (Array.isArray(value)) setWorkOrders(sanitizeUniqueIds(value, 'WO', 3));
          break;
        case 'coolpro_invoices':
          if (Array.isArray(value)) setInvoices(sanitizeUniqueIds(value, 'INV', 3));
          break;
        case 'coolpro_whatsapp_templates':
          if (Array.isArray(value)) setWhatsappTemplates(sanitizeUniqueIds(value, 'TMP', 2));
          break;
        case 'coolpro_settings':
          if (value && typeof value === 'object') {
            const settings = value as any;
            setCompanySettings(Array.isArray(settings.bankAccounts) && settings.bankAccounts.length > 0
              ? { ...settings, bankAccounts: sanitizeUniqueIds(settings.bankAccounts, 'BANK', 2) }
              : settings);
          }
          break;
        case 'coolpro_discounts':
          if (Array.isArray(value)) setDiscounts(sanitizeUniqueIds(value, 'DISC', 3));
          break;
        case 'coolpro_expenses':
          if (Array.isArray(value)) setExpenses(value);
          break;
        case 'coolpro_weekly_profit_shares':
          if (Array.isArray(value)) setWeeklyShares(value);
          break;
      }
    };

    const unsubscribe = subscribeFirebaseCollections((key, value) => {
      applyCloudCollection(key, value);
    }, (error) => {
      console.error('Firestore subscription failed:', error);
      if (active) setCloudErrors(current => ({ ...current, connection: error.message }));
    });

    void getFirebaseCollections([...FIRESTORE_COLLECTION_KEYS]).then((collections) => {
      if (!active) return;
      FIRESTORE_COLLECTION_KEYS.forEach(key => applyCloudCollection(key, collections[key]));
      setIsCloudLoaded(true);
      setCloudErrors(current => {
        const next = { ...current };
        delete next.load;
        return next;
      });
    }).catch((error) => {
      if (!active) return;
      console.error('Initial Firestore load failed:', error);
      setCloudErrors(current => ({ ...current, load: error instanceof Error ? error.message : String(error) }));
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const handlePerformLogin = (user: any, remember = true) => {
    const normalized = getNormalizedRoleFromUser(user);
    setCurrentUser(user);
    setRole(normalized.role);
    setActiveTab(normalized.defaultTab);
    if (normalized.techId) setSelectedTechMobile(normalized.techId);
    if (normalized.helperId) setSelectedHelperMobile(normalized.helperId);
    if (remember) {
      try {
        localStorage.setItem('coolpro_auth_user', JSON.stringify(user));
      } catch (e) {
        console.warn(e);
      }
    }
    showToast(`Login berhasil! Selamat datang, ${user.name} (${user.roleType || normalized.role}).`);
  };

  const handleActivateTechnician = async (technician: any, pin: string, loginAfterSave = true, cloudTechnicians?: any[]) => {
    if (!isCloudLoaded) throw new Error('Data cloud belum selesai dimuat. Coba lagi setelah koneksi pulih.');
    if (!/^\d{6}$/.test(pin)) throw new Error('PIN harus terdiri dari 6 angka.');
    const source = Array.isArray(cloudTechnicians) ? cloudTechnicians : latestDataRef.current.technicians;
    const updatedTechnicians = source.map((tech: any) => tech.id === technician.id ? { ...tech, pin, isActivated: true } : tech);
    if (!updatedTechnicians.some((tech: any) => tech.id === technician.id)) throw new Error('Akun teknisi tidak lagi terdaftar di Firestore.');

    try {
      await saveFirebaseCollection('coolpro_technicians', updatedTechnicians);
      const updatedTech = updatedTechnicians.find((tech: any) => tech.id === technician.id);
      lastSyncedDataRef.current.coolpro_technicians = JSON.stringify(updatedTechnicians);
      latestDataRef.current.technicians = updatedTechnicians;
      setTechnicians(updatedTechnicians);
      setLastSavedTime(`${new Date().toLocaleTimeString('id-ID', { hour12: false })} WIB`);
      setCloudErrors(current => {
        const next = { ...current };
        delete next.coolpro_technicians;
        return next;
      });

      if (!loginAfterSave) return;
      try {
        sessionStorage.setItem('coolpro_last_tech_phone', updatedTech.phone || '');
      } catch (error) {
        console.warn(error);
      }
      const currentUrl = new URL(window.location.href);
      currentUrl.searchParams.delete('invite');
      window.history.replaceState({}, '', `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`);
      handlePerformLogin(updatedTech);
    } catch (error) {
      setCloudErrors(current => ({ ...current, coolpro_technicians: error instanceof Error ? error.message : String(error) }));
      throw error;
    }
  };

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const handleLogout = () => {
    try {
      localStorage.removeItem('coolpro_auth_user');
    } catch (e) {
      console.warn(e);
    }
    setCurrentUser(null);
    showToast('Anda berhasil keluar dari sesi sistem.');
  };

  const handleForceSaveDatabase = async () => {
    const ok = await saveAllToStorage();
    if (ok) {
      showToast('Semua data berhasil disimpan ke Firebase Firestore.');
    } else {
      showToast('Gagal menyimpan data ke Firebase Firestore.', 'error');
    }
  };

  const handleExportDatabase = async () => {
    try {
      const saved = await saveAllToStorage();
      if (!saved) {
        showToast('Gagal menyimpan data ke Firebase sebelum membuat backup.', 'error');
        return;
      }
      const backupData = {
        appName: 'Coolpro AC Jakarta',
        exportedAt: new Date().toISOString(),
        version: '1.0',
        data: {
          customers,
          units,
          workOrders,
          invoices,
          inventory,
          technicians,
          serviceTypes,
          whatsappTemplates,
          companySettings,
          discounts,
          expenses,
          weeklyShares
        }
      };
      const jsonBlob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(jsonBlob);
      const downloadLink = document.createElement('a');
      const datePart = todayStr || new Date().toISOString().split('T')[0];
      downloadLink.href = url;
      downloadLink.download = `coolpro_database_backup_${datePart}.json`;
      document.body.appendChild(downloadLink);
      downloadLink.click();
      document.body.removeChild(downloadLink);
      URL.revokeObjectURL(url);
      showToast('Berkas cadangan (backup JSON) berhasil diunduh ke perangkat Anda!');
    } catch (err) {
      console.error(err);
      showToast('Gagal mengekspor data!', 'error');
    }
  };

  const handleImportDatabase = (file: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const parsed = JSON.parse(text);
        const payload = parsed.data || parsed;

        if (Array.isArray(payload.customers)) {
          const clean = sanitizeUniqueIds(payload.customers, 'CUST', 3, 'coolpro_customers');
          setCustomers(clean);
        }
        if (Array.isArray(payload.units)) {
          const clean = sanitizeUniqueIds(payload.units, 'UNIT', 3, 'coolpro_units');
          setUnits(clean);
        }
        if (Array.isArray(payload.workOrders)) {
          const clean = sanitizeUniqueIds(payload.workOrders, 'WO', 3, 'coolpro_workorders');
          setWorkOrders(clean);
        }
        if (Array.isArray(payload.invoices)) {
          const clean = sanitizeUniqueIds(payload.invoices, 'INV', 3, 'coolpro_invoices');
          setInvoices(clean);
        }
        if (Array.isArray(payload.inventory)) {
          const clean = sanitizeUniqueIds(payload.inventory, 'PART', 3, 'coolpro_inventory');
          setInventory(clean);
        }
        if (Array.isArray(payload.technicians)) {
          const clean = sanitizeUniqueIds(payload.technicians, 'TECH', 2, 'coolpro_technicians');
          setTechnicians(clean);
        }
        if (Array.isArray(payload.serviceTypes)) {
          const clean = sanitizeUniqueIds(payload.serviceTypes, 'SRV', 2, 'coolpro_servicetypes');
          setServiceTypes(clean);
        }
        if (Array.isArray(payload.whatsappTemplates)) {
          const clean = sanitizeUniqueIds(payload.whatsappTemplates, 'TMP', 2, 'coolpro_whatsapp_templates');
          setWhatsappTemplates(clean);
        }
        if (Array.isArray(payload.discounts)) {
          const clean = sanitizeUniqueIds(payload.discounts, 'DISC', 3, 'coolpro_discounts');
          setDiscounts(clean);
        }
        if (Array.isArray(payload.expenses)) setExpenses(payload.expenses);
        if (Array.isArray(payload.weeklyShares)) setWeeklyShares(payload.weeklyShares);
        if (payload.companySettings && typeof payload.companySettings === 'object') {
          if (Array.isArray(payload.companySettings.bankAccounts)) {
            payload.companySettings.bankAccounts = sanitizeUniqueIds(payload.companySettings.bankAccounts, 'BANK', 2);
          }
          setCompanySettings(payload.companySettings);
        }

        setLastSavedTime('');
        showToast('Data database berhasil dipulihkan secara penuh!');
      } catch (err) {
        console.error(err);
        showToast('Format berkas cadangan JSON tidak valid!', 'error');
      }
    };
    reader.readAsText(file);
  };

  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefreshData = async () => {
    setIsRefreshing(true);

    try {
      const remoteCollections = await getFirebaseCollections([...FIRESTORE_COLLECTION_KEYS]);
      const currentWos = Array.isArray(remoteCollections.coolpro_workorders)
        ? sanitizeUniqueIds(remoteCollections.coolpro_workorders, 'WO', 3)
        : workOrders;
      const currentInvs = Array.isArray(remoteCollections.coolpro_invoices)
        ? sanitizeUniqueIds(remoteCollections.coolpro_invoices, 'INV', 3)
        : invoices;

      if (Array.isArray(remoteCollections.coolpro_servicetypes)) setServiceTypes(sanitizeUniqueIds(remoteCollections.coolpro_servicetypes.map((service: any) => ({
        ...service,
        commissionType: service.commissionType ?? 'fixed',
        commissionValue: service.commissionValue ?? ({ 'Coolpro Basic': 25000, 'Coolpro Clean': 35000, 'Coolpro Full': 50000 } as Record<string, number>)[service.name] ?? 0
      })), 'SRV', 2));
      if (Array.isArray(remoteCollections.coolpro_technicians)) setTechnicians(sanitizeUniqueIds(remoteCollections.coolpro_technicians.map((tech: any) => ({
        ...tech,
        commissionScheme: tech.commissionScheme ?? (tech.name?.trim().toLowerCase() === 'threez' ? 'weekly_profit_share' : 'per_service')
      })), 'TECH', 2));
      if (Array.isArray(remoteCollections.coolpro_customers)) setCustomers(sanitizeUniqueIds(remoteCollections.coolpro_customers, 'CUST', 3));
      if (Array.isArray(remoteCollections.coolpro_units)) setUnits(sanitizeUniqueIds(remoteCollections.coolpro_units, 'UNIT', 3));
      if (Array.isArray(remoteCollections.coolpro_inventory)) setInventory(sanitizeUniqueIds(remoteCollections.coolpro_inventory, 'PART', 3));
      if (Array.isArray(remoteCollections.coolpro_whatsapp_templates)) setWhatsappTemplates(sanitizeUniqueIds(remoteCollections.coolpro_whatsapp_templates, 'TMP', 2));
      if (Array.isArray(remoteCollections.coolpro_discounts)) setDiscounts(sanitizeUniqueIds(remoteCollections.coolpro_discounts, 'DISC', 3));
      if (Array.isArray(remoteCollections.coolpro_expenses)) setExpenses(remoteCollections.coolpro_expenses);
      if (Array.isArray(remoteCollections.coolpro_weekly_profit_shares)) setWeeklyShares(remoteCollections.coolpro_weekly_profit_shares);
      if (remoteCollections.coolpro_settings && typeof remoteCollections.coolpro_settings === 'object') setCompanySettings(remoteCollections.coolpro_settings);
      if (Array.isArray(remoteCollections.coolpro_workorders)) setWorkOrders(currentWos);

      FIRESTORE_COLLECTION_KEYS.forEach(key => {
        const value = remoteCollections[key];
        if (value !== null && value !== undefined) lastSyncedDataRef.current[key] = JSON.stringify(value);
        else {
          const sliceForKey: Record<string, string> = {
            coolpro_servicetypes: 'serviceTypes',
            coolpro_technicians: 'technicians',
            coolpro_customers: 'customers',
            coolpro_units: 'units',
            coolpro_inventory: 'inventory',
            coolpro_workorders: 'workOrders',
            coolpro_invoices: 'invoices',
            coolpro_whatsapp_templates: 'whatsappTemplates',
            coolpro_settings: 'companySettings',
            coolpro_discounts: 'discounts',
            coolpro_expenses: 'expenses',
            coolpro_weekly_profit_shares: 'weeklyShares'
          };
          lastSyncedDataRef.current[key] = JSON.stringify(latestDataRef.current[sliceForKey[key]]);
        }
      });

      const { updatedInvoices } = syncAllCompletedWoInvoices(currentWos, currentInvs, todayStr);
      setInvoices(updatedInvoices);

      setIsCloudLoaded(true);
      setCloudErrors(current => {
        const next = { ...current };
        delete next.load;
        return next;
      });

      const completedCount = currentWos.filter((w: any) => w.status === 'Selesai').length;
      showToast(`Data sistem & invoice berhasil diperbarui! ${updatedInvoices.length} Invoice aktif & ${completedCount} WO selesai tersinkron.`);
    } catch (err) {
      console.error('Refresh failed:', err);
      setCloudErrors(current => ({ ...current, load: err instanceof Error ? err.message : String(err) }));
      showToast('Gagal menarik data terbaru dari Firebase. Data lokal tidak diubah.', 'error');
    } finally {
      setTimeout(() => {
        setIsRefreshing(false);
      }, 600);
    }
  };

  const handleResetDemo = () => {
    setServiceTypes(INITIAL_SERVICE_TYPES);
    setTechnicians(INITIAL_TECHNICIANS);
    setCustomers(INITIAL_CUSTOMERS);
    setUnits(INITIAL_UNITS);
    setInventory(INITIAL_INVENTORY);
    setWorkOrders(INITIAL_WORK_ORDERS);
    setInvoices(INITIAL_INVOICES);
    setWhatsappTemplates(INITIAL_WHATSAPP_TEMPLATES);
    setCompanySettings(INITIAL_COMPANY_SETTINGS);
    setDiscounts(INITIAL_DISCOUNTS);
    setExpenses([]);
    setWeeklyShares([]);

    try {
      setLastSavedTime('');
    } catch (err) {
      console.error(err);
    }
    showToast('Data demo berhasil dipulihkan ke pengaturan awal!');
  };

  const handleClearAll = () => {
    setCustomers([]);
    setUnits([]);
    setWorkOrders([]);
    setInvoices([]);
    setExpenses([]);
    setWeeklyShares([]);

    try {
    } catch (err) {
      console.error(err);
    }
    showToast('Semua data operasional (Pelanggan, Unit AC, WO, Invoice) berhasil dibersihkan.', 'info');
  };

  const handleClearTransactions = () => {
    setWorkOrders([]);
    setInvoices([]);

    try {
    } catch (err) {
      console.error(err);
    }
    showToast('Data transaksi Work Order & Invoice berhasil dikosongkan.', 'info');
  };

  const checkScheduleConflict = (techId, date, startTime, endTime, excludeWoId = null) => {
    if (!techId || !date || !startTime || !endTime) return null;
    for (const wo of workOrders) {
      if (wo.id === excludeWoId) continue;
      if (wo.technicianId === techId && wo.scheduleDate === date && ['Terjadwal', 'Konfirmasi', 'Dalam perjalanan', 'Sedang dikerjakan', 'Menunggu Persetujuan Pelanggan', 'Disetujui Pelanggan'].includes(wo.status)) {
        if (!(endTime <= wo.startTime || startTime >= wo.endTime)) {
          return wo;
        }
      }
    }
    return null;
  };

  const handleScheduleCreateWorkOrder = (options: any = {}) => {
    setPendingScheduleCreate({ ...options, id: Date.now() });
    setActiveTab('workorders');
  };

  const handleScheduleOpenWorkOrder = (wo: any) => {
    setPendingScheduleOpenWO({ woId: wo.woNumber || wo.id, id: Date.now() });
    setActiveTab('workorders');
  };

  const handleScheduleCreateCustomerAndWorkOrder = async (customer: any, newUnits: any[], options: any = {}) => {
    if (!isCloudLoaded) throw new Error('Data cloud belum selesai dimuat. Coba lagi setelah koneksi pulih.');
    const latestCustomers = latestDataRef.current.customers || customers;
    const latestUnits = latestDataRef.current.units || units;
    const updatedCustomers = [customer, ...latestCustomers];
    const updatedUnits = [...latestUnits, ...newUnits];
    try {
      await Promise.all([
        saveFirebaseCollection('coolpro_customers', updatedCustomers),
        saveFirebaseCollection('coolpro_units', updatedUnits)
      ]);
      lastSyncedDataRef.current.coolpro_customers = JSON.stringify(updatedCustomers);
      lastSyncedDataRef.current.coolpro_units = JSON.stringify(updatedUnits);
      latestDataRef.current.customers = updatedCustomers;
      latestDataRef.current.units = updatedUnits;
      setCustomers(updatedCustomers);
      setUnits(updatedUnits);
      setLastSavedTime(`${new Date().toLocaleTimeString('id-ID', { hour12: false })} WIB`);
      setPendingScheduleCreate({ ...options, customerId: customer.id, unitId: newUnits[0]?.id || '', id: Date.now() });
      setActiveTab('workorders');
      showToast(`Pelanggan "${customer.name}" dan ${newUnits.length} unit tersimpan. Membuka form WO.`);
    } catch (error) {
      console.error('Gagal menyimpan customer/unit dari kalender ke Firestore:', error);
      const message = error instanceof Error ? error.message : String(error);
      setCloudErrors(current => ({ ...current, scheduleCustomer: message }));
      throw new Error(`Customer/unit gagal disimpan ke Firestore: ${message}`);
    }
  };
  const handleScheduleCreateHandled = (requestId: number) => {
    setPendingScheduleCreate(current => current?.id === requestId ? null : current);
  };
  const handleScheduleWorkOrderOpenHandled = (requestId: number) => {
    setPendingScheduleOpenWO(current => current?.id === requestId ? null : current);
  };

  if (!isCloudLoaded) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6 font-sans">
        <div className={`w-full max-w-xl rounded-2xl border p-6 ${cloudError ? 'border-rose-500/60 bg-rose-950/40' : 'border-slate-700 bg-slate-900'}`}>
          <div className="flex items-start gap-3">
            {cloudError ? <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" /> : <Database className="mt-0.5 h-5 w-5 shrink-0 text-cyan-400 animate-pulse" />}
            <div className="min-w-0">
              <h1 className={`font-bold ${cloudError ? 'text-rose-200' : 'text-white'}`}>{cloudError ? 'Gagal memuat data cloud' : 'Memuat data cloud...'}</h1>
              <p className={`mt-2 break-words text-sm ${cloudError ? 'text-rose-200' : 'text-slate-400'}`}>
                {cloudError || 'Data lokal belum diaktifkan agar tidak menimpa data Firestore sebelum pemuatan selesai.'}
              </p>
              {cloudError && <button type="button" onClick={handleRefreshData} disabled={isRefreshing} className="mt-4 rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-60">{isRefreshing ? 'Mencoba...' : 'Coba lagi'}</button>}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-950 font-sans">
        {toast && (
          <div className={`fixed top-4 right-4 z-50 px-5 py-3 rounded-xl shadow-xl text-white font-medium flex items-center space-x-2 transition-all transform animate-bounce ${toast.type === 'error' ? 'bg-rose-600' : toast.type === 'info' ? 'bg-blue-600' : 'bg-emerald-600'}`}>
            {toast.type === 'error' ? <XCircle className="w-5 h-5"/> : <CheckCircle2 className="w-5 h-5"/>}
            <span>{toast.message}</span>
          </div>
        )}
        <LoginScreen
          technicians={technicians}
          onTechniciansRefresh={setTechnicians}
          onLogin={handlePerformLogin}
          onActivate={handleActivateTechnician}
          showToast={showToast}
          todayStr={todayStr}
          systemDateInfo={systemDateInfo}
          companySettings={companySettings}
          onInstall={handleInstallApp}
          canInstall={Boolean(installPrompt)}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans">
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-5 py-3 rounded-xl shadow-xl text-white font-medium flex items-center space-x-2 transition-all transform animate-bounce ${toast.type === 'error' ? 'bg-rose-600' : toast.type === 'info' ? 'bg-blue-600' : 'bg-emerald-600'}`}>
          {toast.type === 'error' ? <XCircle className="w-5 h-5"/> : <CheckCircle2 className="w-5 h-5"/>}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Switch Account & Role Modal */}
      {showSwitchAccountModal && (
        <div className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-xl w-full p-6 space-y-4 shadow-2xl text-slate-100">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-2xl bg-cyan-600/20 text-cyan-400 flex items-center justify-center border border-cyan-500/30">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-white text-base">Ganti Akun & Alih Role Cepat</h3>
                  <p className="text-xs text-slate-400">Pilih staf untuk beralih tampilan kerja & hak akses secara instan</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSwitchAccountModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
              {technicians.map((tech: any) => {
                const norm = getNormalizedRoleFromUser(tech);
                const isCurrent = currentUser?.id === tech.id;
                return (
                  <button
                    key={tech.id}
                    type="button"
                    onClick={() => {
                      handlePerformLogin(tech);
                      setShowSwitchAccountModal(false);
                    }}
                    className={`w-full text-left p-3 rounded-2xl border transition-all flex items-center justify-between cursor-pointer ${
                      isCurrent
                        ? 'bg-cyan-500/10 border-cyan-500/50 ring-1 ring-cyan-500/30'
                        : 'bg-slate-850 border-slate-800 hover:bg-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center space-x-3">
                      <div className="w-10 h-10 rounded-xl bg-slate-750 text-white font-bold flex items-center justify-center text-xs">
                        {tech.name ? tech.name.split(' ').map((n: string) => n[0]).slice(0, 2).join('') : 'CP'}
                      </div>
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-white text-sm">{tech.name}</span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            norm.role === 'Manager' ? 'bg-purple-500/20 text-purple-300 border-purple-500/40' :
                            norm.role === 'Admin' ? 'bg-blue-500/20 text-blue-300 border-blue-500/40' :
                            norm.role === 'Helper' ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' :
                            'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                          }`}>
                            {tech.roleType || norm.role}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 font-mono mt-0.5">
                          ID: {tech.username || tech.id} • Telp: {tech.phone}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {isCurrent ? (
                        <span className="text-xs font-bold text-cyan-400 bg-cyan-950 px-2.5 py-1 rounded-lg border border-cyan-500/30">
                          Sedang Aktif
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-slate-300 bg-slate-800 hover:bg-cyan-500 hover:text-slate-950 px-2.5 py-1 rounded-lg transition-colors">
                          Pilih Akun
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-800 flex justify-between items-center text-xs text-slate-400">
              <span className="flex items-center space-x-1 text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Sesi otomatis tersimpan di LocalStorage</span>
              </span>
              <button
                type="button"
                onClick={() => setShowSwitchAccountModal(false)}
                className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-xl cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      <header className="bg-slate-900 text-white shadow-md sticky top-0 z-40 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 lg:px-8 py-2.5 sm:py-3 overflow-hidden">
        <div className="flex items-center space-x-3">
          {companySettings?.logoUrl ? (
            <div className="bg-slate-800 p-1 rounded-xl border border-slate-700 shrink-0 flex items-center justify-center w-10 h-10 shadow-inner overflow-hidden">
              <img
                src={companySettings.logoUrl}
                alt={companySettings.name || 'Logo'}
                className="max-h-full max-w-full object-contain rounded"
              />
            </div>
          ) : (
            <div className="bg-cyan-500 p-2 rounded-xl text-slate-900 shadow-inner shrink-0">
              <Wrench className="w-6 h-6 animate-pulse" />
            </div>
          )}
          <div>
            <h1 className="text-lg lg:text-xl font-bold tracking-tight text-cyan-400">{companySettings.name}</h1>
            <p className="hidden sm:block text-xs text-slate-400">Sistem Manajemen Servis & SPK HVAC Jakarta</p>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2 sm:gap-3">
          {/* Realtime Live Clock & Timezone Indicator */}
          <div 
            onClick={() => { if (role === 'Manager') setActiveTab('settings'); }}
            className={`flex items-center space-x-2 px-3 py-1.5 rounded-xl border text-xs transition-all ${
              role === 'Manager' ? 'cursor-pointer hover:opacity-90' : ''
            } ${
              systemDateInfo.isRealtime 
                ? 'bg-slate-800/90 border-slate-700 text-slate-200' 
                : 'bg-amber-950/70 border-amber-500/60 text-amber-200'
            }`}
            title={role === 'Manager' ? 'Klik untuk membuka Pengaturan Tanggal & Jam Sistem' : undefined}
          >
            <span className={`w-2 h-2 rounded-full ${systemDateInfo.isRealtime ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400 animate-ping'}`}></span>
            <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <div className="flex items-center space-x-1.5 text-[11px] leading-tight">
              <span className="font-bold hidden sm:inline">{systemDateInfo.fullDateLabel}</span>
              <span className="font-bold sm:hidden">{todayStr}</span>
              <LiveClockTime isRealtime={systemDateInfo.isRealtime} staticTime={systemDateInfo.timeStr} className="font-mono font-bold text-cyan-300" />
              <span className={`text-[9px] px-1.5 py-0.5 rounded font-extrabold uppercase tracking-wide hidden md:inline ${
                systemDateInfo.isRealtime ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
              }`}>
                {systemDateInfo.isRealtime ? 'Realtime' : 'Manual'}
              </span>
            </div>
          </div>

          {/* Tombol Refresh Data & Munculkan Invoice Terbaru */}
          <button
            type="button"
            onClick={handleRefreshData}
            disabled={isRefreshing}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-gradient-to-r from-cyan-600 to-cyan-500 hover:from-cyan-500 hover:to-cyan-400 text-white rounded-xl text-xs font-bold transition-all shadow-md border border-cyan-400/50 cursor-pointer active:scale-95 disabled:opacity-75"
            title="Segarkan & Perbarui Data Sistem serta Munculkan Invoice Terbaru Secara Otomatis"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-white shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline font-bold">Refresh Data & Invoice</span>
            <span className="sm:hidden font-bold">Refresh</span>
          </button>
          {(role === 'Teknisi' || role === 'Helper') && (
            <button type="button" onClick={openFieldChat} className="relative flex items-center gap-1.5 rounded-xl border border-cyan-400/50 bg-cyan-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-cyan-600">
              <MessageCircle className="h-4 w-4"/><span>Chat</span>
              {internalUnreadCount > 0 && <span className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-rose-600 px-1.5 py-0.5 text-center text-[10px] font-black text-white">{internalUnreadCount}</span>}
            </button>
          )}

          {/* Realtime Persistence Status Badge */}
          <div 
            onClick={() => { if (role === 'Manager') setActiveTab('settings'); }}
            className={`flex max-w-[260px] items-center space-x-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all ${cloudError ? 'bg-rose-950/80 border-rose-500/60 text-rose-300' : lastSavedTime ? 'bg-slate-800/90 border-slate-700 text-emerald-400' : 'bg-slate-800/90 border-slate-700 text-cyan-300'} ${role === 'Manager' ? 'cursor-pointer hover:bg-slate-800' : ''}`}
            title={cloudError || (lastSavedTime ? `Berhasil disimpan ke Firestore pada ${lastSavedTime}` : 'Data cloud berhasil dimuat')}
          >
            {cloudError ? <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-400" /> : <ShieldCheck className={`w-3.5 h-3.5 shrink-0 ${lastSavedTime ? 'text-emerald-400' : 'text-cyan-400'}`} />}
            <span className="truncate text-[11px] font-bold">{cloudError ? `Gagal simpan: ${cloudError}` : lastSavedTime ? 'Data Tersimpan Aman' : 'Data Cloud Dimuat'}</span>
          </div>

          {/* Logged in User Profile & Role Info */}
          <div className="flex items-center space-x-1 sm:space-x-2 bg-slate-800/95 p-1 sm:p-1.5 rounded-2xl border border-slate-700/80 shrink-0">

            {/* User Avatar & Name */}
            <div className="flex items-center space-x-2 pl-1 pr-1.5">
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-black text-xs text-white shrink-0 shadow-sm ${
                role === 'Manager' ? 'bg-purple-600' :
                role === 'Admin' ? 'bg-blue-600' :
                role === 'Helper' ? 'bg-amber-600' : 'bg-cyan-600'
              }`}>
                {currentUser?.name ? currentUser.name.split(' ').map((n: string) => n[0]).slice(0, 2).join('') : 'CP'}
              </div>
              <div className="hidden xl:block text-left leading-tight">
                <p className="font-bold text-white text-xs truncate max-w-[130px]">{currentUser?.name || 'Staf Coolpro'}</p>
                <p className="text-[10px] text-slate-400 font-mono">{currentUser?.username || currentUser?.id}</p>
              </div>
            </div>

            {/* Role Badge */}
            <span className={`hidden sm:inline-flex text-[10.5px] font-black px-2.5 py-1 rounded-xl border ${
              role === 'Manager' ? 'bg-purple-500/20 text-purple-300 border-purple-500/40' :
              role === 'Admin' ? 'bg-blue-500/20 text-blue-300 border-blue-500/40' :
              role === 'Helper' ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' :
              'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                  }`}>
        {role}
      </span>

      {installPrompt && (
        <button type="button" onClick={handleInstallApp} className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-2 py-1.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/20 sm:px-2.5" title="Install Aplikasi Coolpro AC">
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Install Aplikasi</span>
        </button>
      )}

      {role !== 'Teknisi' && role !== 'Helper' && (

  <button
    type="button"
    onClick={() => setShowSwitchAccountModal(true)}
    className="px-2.5 py-1.5 bg-slate-750 hover:bg-slate-700 text-slate-200 hover:text-white rounded-xl text-xs font-bold transition-all flex items-center space-x-1"
    title="Ganti Akun atau Alih Role Lain"
  >
    <UserCheck className="w-3.5 h-3.5 text-cyan-400" />
    <span className="hidden sm:inline">Ganti Akun</span>
  </button>
)}
           

            {/* Logout Button */}
            <button
              type="button"
              onClick={handleLogout}
              className="p-1.5 sm:px-2.5 sm:py-1.5 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 hover:text-rose-200 border border-rose-500/40 rounded-xl text-xs font-bold transition-all flex items-center space-x-1 cursor-pointer"
              title="Keluar dari Akun (Logout)"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row">
        {role !== 'Teknisi' && role !== 'Helper' && (
          <aside className="w-full lg:w-64 bg-slate-900 text-slate-300 flex lg:flex-col justify-between p-3 lg:p-4 border-t lg:border-t-0 lg:border-r border-slate-800 overflow-x-auto lg:overflow-x-visible">
            <nav className="flex lg:flex-col space-x-2 lg:space-x-0 lg:space-y-1.5 w-full">
              {[
                { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['Manager', 'Admin'] },
                { id: 'operations_heading', label: 'OPERASIONAL', icon: Briefcase, roles: ['Manager', 'Admin'], section: true },
                { id: 'schedule', label: 'Jadwal & Kalender', icon: Calendar, roles: ['Manager', 'Admin'] },
                { id: 'workorders', label: 'Work Orders (WO)', icon: FileText, roles: ['Manager', 'Admin'] },
                { id: 'spk', label: 'Surat Perintah Kerja (SPK)', icon: FileText, roles: ['Manager', 'Admin'] },
                { id: 'customers', label: 'Pelanggan & Unit', icon: Users, roles: ['Manager', 'Admin'] },
                { id: 'history', label: 'Riwayat Servis & Rating', icon: CheckCircle2, roles: ['Manager', 'Admin'] },
                { id: 'reminders', label: 'Pengingat Cuci (3 Bln)', icon: Clock, roles: ['Manager', 'Admin'] },
                { id: 'warranty', label: 'Manajemen Garansi', icon: Shield, roles: ['Manager', 'Admin'] },
                { id: 'internal_chat', label: 'Chat Internal', icon: MessageCircle, roles: ['Manager', 'Admin'] },
                { id: 'finance_heading', label: 'KEUANGAN', icon: DollarSign, roles: ['Manager', 'Admin'], section: true },
                { id: 'invoices', label: 'Invoice Fisik (A5) & Pembayaran', icon: DollarSign, roles: ['Manager', 'Admin'] },
                { id: 'financial_report', label: 'Laporan Keuangan', icon: BarChart3, roles: ['Manager', 'Admin'], subMenu: true },
                { id: 'expenses', label: 'Pengeluaran', icon: CreditCard, roles: ['Manager', 'Admin'], subMenu: true },
                { id: 'commissions', label: 'Komisi Teknisi', icon: DollarSign, roles: ['Manager', 'Admin'], subMenu: true },
                { id: 'reports', label: 'Laporan & Analitik', icon: BarChart3, roles: ['Manager', 'Admin'] },
                { id: 'master_data_heading', label: 'MASTER DATA & SISTEM', icon: Settings, roles: ['Manager', 'Admin'], section: true },
                { id: 'services', label: 'Master Jasa Layanan', icon: Briefcase, roles: ['Manager', 'Admin'] },
                { id: 'technicians', label: 'Master Teknisi & Karyawan', icon: UserCheck, roles: ['Manager', 'Admin'] },
                { id: 'inventory', label: 'Stok Suku Cadang', icon: Package, roles: ['Manager', 'Admin'] },
                { id: 'discounts', label: 'Master Data Diskon', icon: Tag, roles: ['Manager', 'Admin'] },
                { id: 'whatsapp_templates', label: 'Template WA & Penilaian', icon: MessageSquare, roles: ['Manager', 'Admin'] },
                { id: 'settings', label: 'Pengaturan', icon: Settings, roles: ['Manager'] },
              ]
                .filter(item => item.roles.includes(role))
                .map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  const unreadCount = item.id === 'workorders'
                    ? workOrders.filter(w => w.onSiteRequestNotes && !w.onSiteRequestRead).length
                    : item.id === 'internal_chat' ? internalUnreadCount : 0;
                  if (item.section) return <div key={item.id} className="px-3.5 pt-4 pb-1 text-[10px] font-black uppercase tracking-widest text-slate-500">{item.label}</div>;

                  return (
                    <button
                      key={item.id}
                      onClick={() => setActiveTab(item.id)}
                      className={`flex items-center justify-between ${item.subMenu ? 'ml-3 px-3 py-2 text-xs' : 'px-3.5 py-2.5 text-sm'} rounded-xl font-medium transition-all whitespace-nowrap ${isActive ? 'bg-cyan-500 text-slate-950 font-semibold shadow-lg shadow-cyan-500/20' : 'hover:bg-slate-800 text-slate-300 hover:text-white'}`}
                    >
                      <div className="flex items-center space-x-3">
                        <Icon className={`w-5 h-5 ${isActive ? 'text-slate-950' : 'text-cyan-400'}`} />
                        <span>{item.label}</span>
                      </div>
                      {unreadCount > 0 && (
                        <span className="bg-rose-600 text-white text-[10px] font-black px-2 py-0.5 rounded-full animate-bounce">
                          {unreadCount}
                        </span>
                      )}
                    </button>
                  );
                })}
            </nav>

            <div className="hidden lg:block pt-6 border-t border-slate-800 mt-6 text-xs text-slate-500">
              <p className="font-semibold text-slate-400">Coolpro AC Jakarta</p>
              <p className="mt-1">Sistem Terintegrasi Profesional.</p>
            </div>
          </aside>
        )}

        <main className={`flex-1 p-4 lg:p-8 overflow-y-auto bg-slate-50 ${isFieldMobileUser ? 'pb-24 lg:pb-8' : ''}`}>
          {activeTab === 'dashboard' && <DashboardView {...{ workOrders, customers, units, technicians, invoices, setActiveTab, formatIDR, todayStr, systemDateInfo, technicianLocations, currentUser, role }} />}
          {activeTab === 'internal_chat' && <InternalChatView
            {...{
              currentUser,
              technicians,
              messages: internalMessages,
              isCloudLoaded,
              showToast,
              selectedRoomId: selectedChatRoomId,
              setSelectedRoomId: setSelectedChatRoomId,
              onRoomOpened: isFieldMobileUser ? openFieldChatRoom : undefined,
              onBackToRoomList: returnToFieldChatList,
              onBackToDashboard: returnToFieldDashboard,
              isFieldUser: isFieldMobileUser
            }}
          />}
          {activeTab === 'customers' && <CustomersView {...{ customers, units, setCustomers, setUnits, workOrders, showToast }} />}
          {activeTab === 'services' && <ServicesView {...{ serviceTypes, setServiceTypes, showToast, formatIDR }} />}
          {activeTab === 'reminders' && <RemindersView {...{ units, customers, workOrders, whatsappTemplates, showToast, todayStr, systemDateInfo, setActiveTab }} />}
          {activeTab === 'whatsapp_templates' && <WhatsappTemplatesView {...{ whatsappTemplates, setWhatsappTemplates, showToast }} />}
          {activeTab === 'technicians' && <TechniciansView {...{ technicians, setTechnicians, workOrders, showToast }} />}
          {activeTab === 'schedule' && <ScheduleView {...{ workOrders, technicians, customers, units, todayStr, onCreateWorkOrder: handleScheduleCreateWorkOrder, onOpenWorkOrder: handleScheduleOpenWorkOrder, onCreateCustomerAndWorkOrder: handleScheduleCreateCustomerAndWorkOrder, isCloudLoaded, showToast }} />}
          {activeTab === 'workorders' && <WorkOrdersView {...{ workOrders, setWorkOrders, customers, units, setUnits, technicians, serviceTypes, whatsappTemplates, inventory, setInventory, checkScheduleConflict, showToast, formatIDR, role, invoices, setInvoices, todayStr, systemDateInfo, discounts, companySettings, handleRefreshData, isRefreshing, saveWorkOrdersToCloud, pendingScheduleCreate, onScheduleCreateHandled: handleScheduleCreateHandled, pendingScheduleOpenWO, onScheduleWorkOrderOpenHandled: handleScheduleWorkOrderOpenHandled }} />}
          {activeTab === 'history' && <ServiceHistoryView {...{ workOrders, setWorkOrders, customers, units, technicians, formatIDR, showToast, role, invoices, setInvoices, whatsappTemplates, companySettings, serviceTypes }} />}
          {activeTab === 'spk' && <SpkManagerView {...{ workOrders, customers, units, technicians, serviceTypes, companySettings, showToast, formatIDR }} />}
          {activeTab === 'warranty' && <WarrantyView {...{ workOrders, setWorkOrders, customers, units, showToast }} />}
          {activeTab === 'inventory' && <InventoryView {...{ inventory, setInventory, showToast, formatIDR }} />}
          {activeTab === 'discounts' && <DiscountsView {...{ discounts, setDiscounts, showToast, formatIDR }} />}
          {activeTab === 'invoices' && <InvoicesView {...{ invoices, setInvoices, customers, workOrders, units, technicians, whatsappTemplates, formatIDR, showToast, companySettings, handleRefreshData, isRefreshing }} />}
          {activeTab === 'reports' && <ReportsView {...{ workOrders, units, invoices, expenses, formatIDR }} />}
          {activeTab === 'financial_report' && <FinanceReportView {...{ workOrders, invoices, expenses, technicians, serviceTypes, formatIDR, todayStr }} />}
          {activeTab === 'expenses' && <ExpensesView {...{ expenses, setExpenses, technicians, currentUser, showToast, formatIDR, todayStr, isCloudLoaded }} />}
          {activeTab === 'commissions' && <TechnicianCommissionsView {...{ workOrders, invoices, technicians, serviceTypes, expenses, setExpenses, setWorkOrders, weeklyShares, setWeeklyShares, currentUser, showToast, formatIDR, todayStr, isCloudLoaded, setActiveTab }} />}
          {activeTab === 'settings' && (
            <SettingsView
              companySettings={companySettings}
              setCompanySettings={setCompanySettings}
              handleResetDemo={handleResetDemo}
              handleClearAll={handleClearAll}
              handleClearTransactions={handleClearTransactions}
              customersCount={customers.length}
              unitsCount={units.length}
              workOrdersCount={workOrders.length}
              invoicesCount={invoices.length}
              inventoryCount={inventory.length}
              discountsCount={discounts.length}
              showToast={showToast}
              todayStr={todayStr}
              systemDateInfo={systemDateInfo}
              handleForceSaveDatabase={handleForceSaveDatabase}
              handleExportDatabase={handleExportDatabase}
              handleImportDatabase={handleImportDatabase}
              lastSavedTime={lastSavedTime}
            />
          )}
          {activeTab === 'tech_mobile' && <TechMobileView {...{ currentUser, technicians, workOrders, setWorkOrders, inventory, customers, units, setUnits, serviceTypes, selectedTechMobile, setSelectedTechMobile, showToast, formatIDR, companySettings, todayStr, systemDateInfo, invoices, setInvoices, saveWorkOrdersToCloud }} />}
          {activeTab === 'helper_mobile' && <HelperMobileView {...{ currentUser, technicians, workOrders, customers, units, selectedHelperMobile, setSelectedHelperMobile, showToast, companySettings, todayStr, systemDateInfo }} />}
          {activeTab === 'tech_maps' && <LiveTeamMap {...{ locations: technicianLocations, workOrders, customers, technicians, todayStr, currentUser, role, locationWarning }} className="min-h-[400px]" />}
        </main>
      </div>
      {isFieldMobileUser && (
        <nav className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-3 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(15,23,42,0.12)] backdrop-blur lg:hidden" aria-label="Navigasi Teknisi">
          <button type="button" onClick={returnToFieldDashboard} className={`flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-bold ${activeTab !== 'internal_chat' ? 'text-cyan-800' : 'text-slate-500'}`}>
            <LayoutDashboard className="h-5 w-5"/><span>Dashboard</span>
          </button>
          <button type="button" onClick={openFieldChat} className={`relative flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-bold ${activeTab === 'internal_chat' ? 'text-cyan-800' : 'text-slate-500'}`}>
            <MessageSquare className="h-5 w-5"/><span>Chat Internal</span>
            {internalUnreadCount > 0 && <span className="absolute left-1/2 top-1 ml-2 min-w-5 rounded-full bg-rose-600 px-1.5 py-0.5 text-center text-[10px] font-black text-white">{internalUnreadCount}</span>}
          </button>
          <button type="button" onClick={openFieldMaps} className={`flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-bold ${activeTab === 'tech_maps' ? 'text-cyan-800' : 'text-slate-500'}`}>
            <MapPin className="h-5 w-5"/><span>Maps</span>
          </button>
        </nav>
      )}
    </div>
  );
}