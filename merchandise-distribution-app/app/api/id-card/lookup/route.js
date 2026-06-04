import { query } from '@/lib/db';

const normalizeIdCard = (value) => String(value || '').trim();

export async function POST(request) {
  try {
    const { id_card_code } = await request.json();
    const normalizedIdCard = normalizeIdCard(id_card_code);

    if (!normalizedIdCard || normalizedIdCard.length > 255) {
      return Response.json(
        {
          success: false,
          message: 'ID card harus disediakan',
        },
        { status: 400 }
      );
    }

    const rows = await query(
      `SELECT
        c.rfid_code,
        e.nik,
        e.nama,
        e.departemen,
        EXISTS (
          SELECT 1
          FROM redeem_history rh
          WHERE rh.nik = e.nik
        ) AS already_redeemed
       FROM employee_id_cards c
       JOIN employees e ON e.nik = c.nik
       WHERE c.rfid_code = ? AND c.status = 'active'
       LIMIT 1`,
      [normalizedIdCard]
    );

    if (rows.length === 0) {
      return Response.json(
        {
          success: false,
          message: 'ID card belum dipairing dengan NIK',
        },
        { status: 404 }
      );
    }

    const employee = rows[0];

    return Response.json({
      success: true,
      data: {
        id_card_code: employee.rfid_code,
        nik: employee.nik,
        nama: employee.nama,
        departemen: employee.departemen,
        already_redeemed: Boolean(employee.already_redeemed),
      },
    });
  } catch (error) {
    console.error('[ID Card Lookup Error]', error);

    return Response.json(
      {
        success: false,
        message: 'Gagal membaca pairing ID card',
        error: error.message,
      },
      { status: 500 }
    );
  }
}
