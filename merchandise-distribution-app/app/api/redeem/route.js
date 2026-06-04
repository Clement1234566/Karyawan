import { getConnection } from '@/lib/db';

export async function POST(request) {
  const connection = await getConnection();

  try {
    const { nik, prize_rfid } = await request.json();

    if (!nik) {
      return Response.json(
        {
          success: false,
          message: 'NIK harus diisi',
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
        [nik]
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
        [nik]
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

      // Simpan history
      await connection.execute(
        `
        INSERT INTO redeem_history
        (
          nik,
          departemen,
          rfid_code,
          prize_name
        )
        VALUES (?, ?, ?, ?)
        `,
        [
          employee.nik,
          employee.departemen,
          prize_rfid || null,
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
          rfid_code: prize_rfid || null,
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