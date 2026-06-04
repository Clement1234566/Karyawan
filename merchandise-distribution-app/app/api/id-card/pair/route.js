import { getConnection } from '@/lib/db';

const normalizeNik = (value) => String(value || '').replace(/\D/g, '');
const normalizeIdCard = (value) => String(value || '').trim();

export async function POST(request) {
  const connection = await getConnection();

  try {
    const { nik, id_card_code } = await request.json();
    const normalizedNik = normalizeNik(nik);
    const normalizedIdCard = normalizeIdCard(id_card_code);

    if (!/^\d{6,20}$/.test(normalizedNik)) {
      return Response.json(
        {
          success: false,
          message: 'NIK harus berupa angka 6-20 digit',
        },
        { status: 400 }
      );
    }

    if (!normalizedIdCard || normalizedIdCard.length > 255) {
      return Response.json(
        {
          success: false,
          message: 'ID card harus disediakan',
        },
        { status: 400 }
      );
    }

    await connection.beginTransaction();

    const [employees] = await connection.execute(
      'SELECT nik, nama, departemen FROM employees WHERE nik = ?',
      [normalizedNik]
    );

    if (employees.length === 0) {
      await connection.rollback();

      return Response.json(
        {
          success: false,
          message: 'NIK tidak terdaftar dalam database karyawan',
        },
        { status: 404 }
      );
    }

    const [cardOwners] = await connection.execute(
      'SELECT nik FROM employee_id_cards WHERE rfid_code = ? AND status = ? LIMIT 1',
      [normalizedIdCard, 'active']
    );

    if (cardOwners.length > 0 && cardOwners[0].nik !== normalizedNik) {
      await connection.rollback();

      return Response.json(
        {
          success: false,
          message: `ID card sudah dipairing dengan NIK ${cardOwners[0].nik}`,
        },
        { status: 409 }
      );
    }

    const [existingPairings] = await connection.execute(
      'SELECT id, rfid_code FROM employee_id_cards WHERE nik = ? LIMIT 1',
      [normalizedNik]
    );

    if (existingPairings.length > 0) {
      await connection.execute(
        'UPDATE employee_id_cards SET rfid_code = ?, status = ? WHERE id = ?',
        [normalizedIdCard, 'active', existingPairings[0].id]
      );
    } else {
      await connection.execute(
        'INSERT INTO employee_id_cards (nik, rfid_code, status) VALUES (?, ?, ?)',
        [normalizedNik, normalizedIdCard, 'active']
      );
    }

    await connection.commit();

    const employee = employees[0];

    return Response.json({
      success: true,
      message: 'ID card berhasil dipairing',
      data: {
        id_card_code: normalizedIdCard,
        nik: employee.nik,
        nama: employee.nama,
        departemen: employee.departemen,
      },
    });
  } catch (error) {
    await connection.rollback();
    console.error('[ID Card Pair Error]', error);

    return Response.json(
      {
        success: false,
        message: 'Gagal menyimpan pairing ID card',
        error: error.message,
      },
      { status: 500 }
    );
  } finally {
    connection.release();
  }
}
