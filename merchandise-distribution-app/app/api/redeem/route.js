import { getConnection } from '@/lib/db';

const normalizeNik = (value) => String(value || '').replace(/\D/g, '');
const normalizeIdCard = (value) => String(value || '').trim();

export async function POST(request) {
  const connection = await getConnection();

  try {
    const { nik, id_card_code, prize_rfid } = await request.json();
    const normalizedNik = normalizeNik(nik);
    const normalizedIdCard = normalizeIdCard(id_card_code || prize_rfid);

    if (!/^\d{6,20}$/.test(normalizedNik)) {
      return Response.json(
        {
          success: false,
          message: 'NIK harus berupa angka 6-20 digit',
        },
        { status: 400 }
      );
    }

    await connection.beginTransaction();

    try {
      // Cari employee
      const [employees] = await connection.execute(
        `
        SELECT nik, nama, departemen
        FROM employees
        WHERE nik = ?
        `,
        [normalizedNik]
      );

      if (employees.length === 0) {
        await connection.rollback();

        return Response.json(
          {
            success: false,
            message: 'NIK tidak terdaftar',
          },
          { status: 404 }
        );
      }

      const employee = employees[0];

      // Cek apakah sudah redeem
      const [history] = await connection.execute(
        `
        SELECT id
        FROM redeem_history
        WHERE nik = ?
        `,
        [normalizedNik]
      );

      if (history.length > 0) {
        await connection.rollback();

        return Response.json(
          {
            success: false,
            message: 'NIK ini sudah pernah redeem',
          },
          { status: 403 }
        );
      }

      // Ambil hadiah TAS
      const [prizes] = await connection.execute(
        `
        SELECT id, name, qty
        FROM prizes
        WHERE qty > 0
        LIMIT 1
        `
      );

      if (prizes.length === 0) {
        await connection.rollback();

        return Response.json(
          {
            success: false,
            message: 'Stok hadiah habis',
          },
          { status: 404 }
        );
      }

      const prize = prizes[0];

      if (normalizedIdCard) {
        const [cardOwners] = await connection.execute(
          'SELECT nik FROM employee_id_cards WHERE rfid_code = ? AND status = ? LIMIT 1',
          [normalizedIdCard, 'active']
        );

        if (cardOwners.length > 0 && cardOwners[0].nik !== employee.nik) {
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
          [employee.nik]
        );

        if (existingPairings.length > 0) {
          if (existingPairings[0].rfid_code !== normalizedIdCard) {
            await connection.execute(
              'UPDATE employee_id_cards SET rfid_code = ?, status = ? WHERE id = ?',
              [normalizedIdCard, 'active', existingPairings[0].id]
            );
          }
        } else {
          await connection.execute(
            'INSERT INTO employee_id_cards (nik, rfid_code, status) VALUES (?, ?, ?)',
            [employee.nik, normalizedIdCard, 'active']
          );
        }
      }

      // Simpan history
      await connection.execute(
        `
        INSERT INTO redeem_history
        (
          nik,
          name,
          departemen,
          rfid_code,
          prize_name
        )
        VALUES (?, ?, ?, ?, ?)
        `,
        [
          employee.nik,
          employee.nama,
          employee.departemen,
          normalizedIdCard || null,
          prize.name,
        ]
      );

      // Kurangi stok
      await connection.execute(
        `
        UPDATE prizes
        SET qty = qty - 1
        WHERE id = ?
        `,
        [prize.id]
      );

      await connection.commit();

      return Response.json({
        success: true,
        data: {
          nik: employee.nik,
          nama: employee.nama,
          departemen: employee.departemen,
          prize_name: prize.name,
          rfid_code: normalizedIdCard || null,
          redeemed_at: new Date().toISOString(),
        },
      });
    } catch (err) {
      await connection.rollback();
      throw err;
    }
  } catch (error) {
    console.error('[Redeem Error]', error);

    return Response.json(
      {
        success: false,
        message: 'Terjadi kesalahan server',
        error: error.message,
      },
      { status: 500 }
    );
  } finally {
    connection.release();
  }
}
