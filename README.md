# Học từ vựng tiếng Anh (chạy local)

Web học từ chạy trên máy của bạn: **Học từ mới · Ôn tập theo lịch · Sổ tay**. Có sẵn 1.743 từ theo 54 chủ đề, 5 chặng. Không cần tài khoản, không cần mạng, tiến độ lưu ngay trên máy.

## Cài đặt (Windows)

1. Cài [Node.js](https://nodejs.org) bản 22 trở lên và [Git](https://git-scm.com).
2. Mở PowerShell, chạy:
   ```powershell
   git clone https://github.com/ThaiLee2704/Mochi_Clone.git
   cd Mochi_Clone
   powershell -ExecutionPolicy Bypass -File install-autostart.ps1
   ```
   Dòng cuối cài để server tự chạy ngầm mỗi khi bạn đăng nhập Windows, nhờ vậy mới nhận được thông báo nhắc ôn.
3. Lần đầu, bấm đúp `start-hidden.vbs` để bật server ngay. Các lần sau server tự bật.
4. Mở **http://127.0.0.1:5173**, nên lưu vào bookmark.

## Cập nhật

Khi có bản mới, góc trên bên phải web hiện nút **"Có bản mới · Cập nhật"**. Bấm 1 lần là xong: web tự tải bản mới, tự khởi động lại rồi tải lại trang.
- Tiến độ học **giữ nguyên**.
- Từ mới được thêm vào.
- Từ bạn đã tự sửa hoặc tự xóa không bị ghi đè.

Cách khác: bấm đúp `update.cmd` trong thư mục.

## Cách học

- **Học từ mới:** mỗi bài 10 từ, gồm xem thẻ từ, gõ lại từ, rồi điền từ. Cuối bài chọn từ để lưu vào Sổ tay.
- **Ôn tập:** có 5 cấp nhớ. Câu hỏi trộn 4 dạng: câu đục lỗ chọn 1 trong 3 từ, nghĩa → gõ từ, từ → chọn nghĩa, câu đục lỗ gõ từ.
  - **Trả lời đúng thì sang mốc ôn tiếp theo:**

    | Cấp | Chờ trước lần ôn tới |
    |---|---|
    | 1 | 10 phút → 1 giờ → 9 giờ |
    | 2 | 1 ngày |
    | 3 | 3 ngày |
    | 4 | 8 ngày |
    | 5 (đã thuộc) | 20 → 50 → 125 ngày… |

  - **Trả lời sai thì lùi 2 cấp** và gặp lại từ sau 10 phút để nhớ lại. Lần gặp lại này không cho lên cấp: trả lời đúng thì từ ở nguyên cấp vừa lùi và chờ đủ thời gian của cấp đó. Ví dụ: cấp 4 trả lời sai → cấp 2 → 10 phút sau trả lời đúng → vẫn cấp 2, hẹn 1 ngày.
- **Sổ tay:** xem từ theo cấp. Bỏ tích rồi bấm Lưu để cho từ "ngủ đông". Tìm kiếm không cần gõ dấu. Thêm, sửa, xóa từ.
- **Thông báo Windows** khi đến giờ ôn, kể cả khi trình duyệt đang đóng. Chỉnh giờ yên lặng, số từ mỗi bài, tỉ lệ dạng câu ở **Ôn tập → Cài đặt**.

## Dữ liệu của bạn

- Tiến độ học (`data/progress.json`) và danh sách từ của riêng bạn (`data/words.json`) chỉ nằm trên máy bạn.
- Mỗi ngày tự sao lưu vào `data/backups/`, giữ 14 ngày. Ở **Ôn tập → Cài đặt** có nút tải bản sao lưu và khôi phục.

## Khi gặp sự cố

- **Web không mở được:** bấm đúp `start-hidden.vbs` rồi mở lại trang.
- **Xem lỗi:** mở `data/server.log`.
- **Tắt server:**
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts\restart.ps1 -Stop
  ```
- **Bỏ tự chạy khi đăng nhập:**
  ```powershell
  powershell -ExecutionPolicy Bypass -File install-autostart.ps1 -Remove
  ```
- **macOS/Linux:** chạy `node server.js` trong thư mục. Không có thông báo nhắc ôn và các file `.cmd`/`.vbs`.
