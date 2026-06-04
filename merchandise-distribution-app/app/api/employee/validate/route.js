import { query } from '@/lib/db';

export async function POST(request) {
  try {
    const { nik } = await request.json();

    if (!nik || typeof nik !== 'string') {
      return Response.json({
        success: false,
        message: 'NIK harus disediakan',
      }, { status: 400 });
    }

    const normalizedNik = nik.replace(/\D/g, '');

    if (!/^\d{6,20}$/.test(normalizedNik)) {
      return Response.json({
        success: false,
        message: 'NIK harus berupa angka 6-20 digit',
      }, { status: 400 });
    }

    // Check if employee exists
    const employees = await query(
      'SELECT id, nama, departemen FROM employees WHERE nik = ?',
      [normalizedNik]
    );

    if (employees.length === 0) {
      return Response.json({
        success: false,
        message: 'NIK tidak terdaftar dalam database karyawan',
      }, { status: 404 });
    }

    // Check if already redeemed
    const redeemHistory = await query(
      'SELECT id FROM redeem_history WHERE nik = ?',
      [normalizedNik]
    );

    if (redeemHistory.length > 0) {
      return Response.json({
        success: false,
        message: 'NIK ini sudah pernah melakukan redeem dan tidak bisa submit lagi',
      }, { status: 403 });
    }

    const employee = employees[0];

    return Response.json({
      success: true,
      message: 'NIK valid dan belum melakukan redeem',
      data: {
        nik: normalizedNik,
        nama: employee.nama,
        departemen: employee.departemen,
      },
    });
  } catch (error) {
    console.error('[v0] Validate API Error:', error);
    return Response.json({
      success: false,
      message: 'Gagal memvalidasi NIK',
      error: error.message,
    }, { status: 500 });
  }
}
