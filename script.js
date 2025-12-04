// Global variables
let bookings = [];
let currentDate = new Date();
let currentSection = 'booking';
let currentBookingId = null;
const API = 'https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec'; // Replace with your actual deployment ID

// Configuration - Please update this with your actual Google Apps Script deployment URL
// To get your deployment URL:
// 1. Open your Google Apps Script project
// 2. Click "Deploy" > "New deployment"
// 3. Choose "Web app" as the type
// 4. Select "Execute as me" and "Anyone" for access
// 5. Copy the "Web app URL" and replace the placeholder above

// DOM Elements
const bookingForm = document.getElementById('bookingForm');
const searchInput = document.getElementById('searchBookings');
const filterRoom = document.getElementById('filterRoom');

// Initialize the application
document.addEventListener('DOMContentLoaded', function() {
    generateTimeSlots();
    loadBookingsForCalendar();

    // Set minimum date to today
    document.getElementById('bookingDate').min = new Date().toISOString().split('T')[0];

    // Add event listeners
    document.getElementById('bookingDate').addEventListener('change', function() {
        updateAvailableSlots();
        updateCalendarOnDateChange();
    });
    document.getElementById('roomSelect').addEventListener('change', updateAvailableSlots);
    document.getElementById('startTime').addEventListener('change', updateEndTimeOptions);
    bookingForm.addEventListener('submit', handleBookingSubmit);
    searchInput.addEventListener('input', filterBookings);
    filterRoom.addEventListener('change', filterBookings);
});

// Navigation functions
function showSection(section) {
    // Hide all sections
    document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
    
    // Update active nav button
    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelector(`[onclick="showSection('${section}')"]`).classList.add('active');

    // Show selected section
    document.getElementById(section + '-section').classList.remove('hidden');
    currentSection = section;

    if (section === 'calendar') {
        generateCalendar();
    } else if (section === 'manage') {
        loadBookingsList();
    }
}

// Time slots generation
function generateTimeSlots() {
    const startTimeSelect = document.getElementById('startTime');
    const endTimeSelect = document.getElementById('endTime');

    // Clear existing options
    startTimeSelect.innerHTML = '<option value="">เลือกเวลาเริ่มต้น</option>';
    endTimeSelect.innerHTML = '<option value="">เลือกเวลาสิ้นสุด</option>';

    // Generate time slots from 08:00 to 18:00 (15-minute intervals)
    for (let hour = 8; hour <= 18; hour++) {
        for (let minute = 0; minute < 60; minute += 15) {
            if (hour === 18 && minute > 0) break; // Stop at 18:00

            const timeString = `${hour.toString().padStart(2, '0')}:${minute.toString().padStart(2, '0')}`;

            const startOption = new Option(timeString, timeString);
            const endOption = new Option(timeString, timeString);

            startTimeSelect.appendChild(startOption);
            endTimeSelect.appendChild(endOption);
        }
    }
}

// Update available time slots based on selected date and room
function updateAvailableSlots() {
    const selectedDate = document.getElementById('bookingDate').value;
    const selectedRoom = document.getElementById('roomSelect').value;

    if (!selectedDate || !selectedRoom) return;

    // Filter bookings for selected date and room
    const dayBookings = bookings.filter(booking =>
        booking.date === selectedDate && booking.room_id === selectedRoom
    );

    // Update available time slots based on existing bookings
    const startTimeSelect = document.getElementById('startTime');
    const options = Array.from(startTimeSelect.querySelectorAll('option')).slice(1); // Skip first option

    options.forEach(option => {
        if (option.value === '') return;

        const isAvailable = !dayBookings.some(booking => {
            const bookingStart = booking.start_time;
            const bookingEnd = booking.end_time;
            return option.value >= bookingStart && option.value < bookingEnd;
        });

        option.disabled = !isAvailable;
        option.style.color = isAvailable ? 'black' : 'red';
    });
}

// Update end time options based on selected start time
function updateEndTimeOptions() {
    const startTime = document.getElementById('startTime').value;
    const endTimeSelect = document.getElementById('endTime');

    if (!startTime) return;

    const options = Array.from(endTimeSelect.querySelectorAll('option')).slice(1); // Skip first option
    options.forEach(option => {
        if (option.value === '') return;
        option.disabled = option.value <= startTime;
    });
}

// Handle booking form submission
async function handleBookingSubmit(e) {
    e.preventDefault();

    // Show loading indicator
    showLoading();

    const formData = {
        date: document.getElementById('bookingDate').value,
        room_id: document.getElementById('roomSelect').value,
        start_time: document.getElementById('startTime').value,
        end_time: document.getElementById('endTime').value,
        booker: document.getElementById('bookerName').value,
        phone: document.getElementById('phoneNumber').value,
        zoom: document.querySelector('input[name="zoomUsage"]:checked')?.value || '',
        documents: document.getElementById('documents').value
    };

    try {
        const res = await fetch(API, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(formData)
        });

        const result = await res.json();

        if (!result.ok) {
            showAlert(result.error || 'การจองล้มเหลว', 'error');
            return;
        }

        showAlert('จองห้องประชุมเรียบร้อยแล้ว!', 'success');

        // Reset form
        bookingForm.reset();

        // Reload bookings
        await loadBookingsForCalendar(new Date(formData.date));

        // Refresh calendar if currently viewing
        if (currentSection === 'calendar') {
            generateCalendar();
        }

        // Refresh bookings list if currently viewing
        if (currentSection === 'manage') {
            loadBookingsList();
        }
    } catch (error) {
        console.error('Error submitting booking:', error);
        showAlert('เกิดข้อผิดพลาดในการส่งข้อมูล', 'error');
    } finally {
        // Hide loading indicator
        hideLoading();
    }
}

// Calendar functions
function generateCalendar() {
    const calendarGrid = document.getElementById('calendarGrid');
    const monthElement = document.getElementById('currentMonth');

    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    // Set month display
    const monthNames = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
                        'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
    monthElement.textContent = `${monthNames[month]} ${year + 543}`;

    // Show loading state
    calendarGrid.innerHTML = '<div class="col-span-full text-center py-8 text-gray-500">กำลังโหลดปฏิทิน...</div>';

    // Get first day of month and number of days
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    // Clear and generate calendar after a short delay to show loading message
    setTimeout(() => {
        // Clear calendar
        calendarGrid.innerHTML = '';

        // Add empty cells for days before month starts
        for (let i = 0; i < firstDay; i++) {
            const emptyDay = document.createElement('div');
            emptyDay.className = 'aspect-square bg-gray-200/50 rounded shadow-sm';
            calendarGrid.appendChild(emptyDay);
        }

        // Add days of month
        for (let day = 1; day <= daysInMonth; day++) {
            const dayElement = document.createElement('div');
            const dateString = `${year}-${(month + 1).toString().padStart(2, '0')}-${day.toString().padStart(2, '0')}`;

            // Check if day has bookings
            const dayBookings = bookings.filter(booking => booking.date === dateString);
            const hasBookings = dayBookings.length > 0;

            dayElement.className = `calendar-day aspect-square rounded shadow-sm flex items-center justify-center cursor-pointer font-semibold transition-all duration-300 ${
                hasBookings ? 'booked-day shadow-md' : 'bg-white text-gray-700 hover:bg-blue-50 hover:shadow-md hover:scale-105'
            }`;

            dayElement.textContent = day;

            if (hasBookings) {
                dayElement.addEventListener('click', () => showBookingDetails(dateString, dayBookings));
            }

            calendarGrid.appendChild(dayElement);
        }
    }, 100);
}

// Update the calendar when date is selected in booking form
function updateCalendarOnDateChange() {
    const bookingDate = document.getElementById('bookingDate').value;
    if (!bookingDate) return;

    const dateObj = new Date(bookingDate);
    currentDate = dateObj;
    generateCalendar();

    // Show bookings for the selected date in the calendar
    const dayBookings = bookings.filter(booking => booking.date === bookingDate);
    if (dayBookings.length > 0) {
        showBookingDetails(bookingDate, dayBookings);
    }
}

// Show booking details in modal
function showBookingDetails(date, dayBookings) {
    const modal = document.getElementById('bookingModal');
    const content = document.getElementById('modalContent');

    content.innerHTML = `
        <div class="border-b pb-2 mb-4">
            <h4 class="font-semibold text-lg">วันที่ ${new Date(date).toLocaleDateString('th-TH')}</h4>
        </div>
        ${dayBookings.map(b => `
            <div class="bg-gray-50 p-4 rounded-lg mb-3">
                <p><strong>ห้อง:</strong> ${b.room_id}</p>
                <p><strong>เวลา:</strong> ${b.start_time} - ${b.end_time}</p>
                <p><strong>ผู้จอง:</strong> ${b.booker}</p>
                <p><strong>เบอร์ติดต่อ:</strong> ${b.phone}</p>
                <p><strong>Zoom:</strong> ${b.zoom}</p>
                ${b.documents ? `<p><strong>หมายเหตุ:</strong> ${b.documents}</p>` : ''}
            </div>
        `).join('')}
    `;

    // Store current booking ID for potential cancellation
    currentBookingId = dayBookings[0]?.id || null;
    
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

// Close modal
function closeModal() {
    const modal = document.getElementById('bookingModal');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

// Calendar navigation
async function previousMonth() {
    currentDate.setMonth(currentDate.getMonth() - 1);
    await loadBookingsForCalendar(currentDate);
    generateCalendar();
}

async function nextMonth() {
    currentDate.setMonth(currentDate.getMonth() + 1);
    await loadBookingsForCalendar(currentDate);
    generateCalendar();
}

// API functions
async function loadBookingsForCalendar(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    
    try {
        const res = await fetch(`${API}?month=${year}-${month}`);
        bookings = await res.json();
        return bookings;
    } catch (error) {
        console.error('Error loading bookings:', error);
        return [];
    }
}

// Bookings listing
function loadBookingsList() {
    const bookingsList = document.getElementById('bookingsList');

    // Sort bookings by date (most recent first)
    const sortedBookings = [...bookings].sort((a, b) =>
        new Date(b.date) - new Date(a.date) || b.start_time.localeCompare(a.start_time)
    );

    if (sortedBookings.length === 0) {
        bookingsList.innerHTML = '<p class="text-center text-gray-500 py-8">ไม่มีการจองที่ถูกบันทึก</p>';
        return;
    }

    bookingsList.innerHTML = sortedBookings.map(booking => `
        <div class="booking-item">
            <div class="booking-header">
                <div>
                    <div class="booking-date-time">${formatDate(booking.date)} | ${booking.start_time} - ${booking.end_time}</div>
                    <div class="font-medium">${booking.room_id}</div>
                </div>
                <div class="booking-actions">
                    <button class="edit-btn" onclick="editBooking('${booking.id}')">แก้ไข</button>
                    <button class="delete-btn" onclick="confirmDeleteBooking('${booking.id}')">ลบ</button>
                </div>
            </div>
            <div class="booking-details">
                <p><strong>ผู้จอง:</strong> ${booking.booker}</p>
                <p><strong>เบอร์ติดต่อ:</strong> ${booking.phone}</p>
                <p><strong>Zoom:</strong> ${booking.zoom}</p>
                ${booking.documents ? `<p><strong>หมายเหตุ:</strong> ${booking.documents}</p>` : ''}
            </div>
        </div>
    `).join('');
}

// Add a function to refresh bookings list
async function refreshBookingsList() {
    if (currentSection === 'manage') {
        loadBookingsList();
    } else if (currentSection === 'calendar') {
        generateCalendar();
    }
}

// Format date to Thai format
function formatDate(dateString) {
    const date = new Date(dateString);
    const options = { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' };
    return date.toLocaleDateString('th-TH', options);
}

// Filtering
function filterBookings() {
    const searchTerm = searchInput.value.toLowerCase();
    const roomFilter = filterRoom.value;
    
    const filteredBookings = bookings.filter(booking => {
        const matchesSearch = booking.booker.toLowerCase().includes(searchTerm) || 
                             booking.phone.includes(searchTerm);
        const matchesRoom = roomFilter === '' || booking.room_id === roomFilter;
        return matchesSearch && matchesRoom;
    });
    
    const bookingsList = document.getElementById('bookingsList');
    if (filteredBookings.length === 0) {
        bookingsList.innerHTML = '<p class="text-center text-gray-500 py-8">ไม่พบการจองที่ตรงกับเงื่อนไข</p>';
        return;
    }
    
    bookingsList.innerHTML = filteredBookings.map(booking => `
        <div class="booking-item">
            <div class="booking-header">
                <div>
                    <div class="booking-date-time">${formatDate(booking.date)} | ${booking.start_time} - ${booking.end_time}</div>
                    <div class="font-medium">${booking.room_id}</div>
                </div>
                <div class="booking-actions">
                    <button class="edit-btn" onclick="editBooking('${booking.id}')">แก้ไข</button>
                    <button class="delete-btn" onclick="confirmDeleteBooking('${booking.id}')">ลบ</button>
                </div>
            </div>
            <div class="booking-details">
                <p><strong>ผู้จอง:</strong> ${booking.booker}</p>
                <p><strong>เบอร์ติดต่อ:</strong> ${booking.phone}</p>
                <p><strong>Zoom:</strong> ${booking.zoom}</p>
                ${booking.documents ? `<p><strong>หมายเหตุ:</strong> ${booking.documents}</p>` : ''}
            </div>
        </div>
    `).join('');
}

// Alert functions
function showAlert(message, type) {
    const alertDiv = document.getElementById('alert');
    const alertMessage = document.getElementById('alertMessage');

    alertMessage.textContent = message;
    alertDiv.className = `alert ${type}`;

    // Show the alert
    alertDiv.classList.remove('hidden');

    // Auto-hide after 5 seconds
    setTimeout(() => {
        if (!alertDiv.classList.contains('hidden')) {
            alertDiv.classList.add('hidden');
        }
    }, 5000);
}

// Show loading indicator
function showLoading() {
    const submitBtn = document.querySelector('#bookingForm button[type="submit"]');
    const originalText = submitBtn.innerHTML;
    submitBtn.innerHTML = '<span class="flex items-center justify-center"><svg class="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg> กำลังประมวลผล...</span>';
    submitBtn.disabled = true;

    // Store the original text for later use
    submitBtn.dataset.originalText = originalText;
}

// Hide loading indicator
function hideLoading() {
    const submitBtn = document.querySelector('#bookingForm button[type="submit"]');
    submitBtn.innerHTML = submitBtn.dataset.originalText || 'จองห้องประชุม';
    submitBtn.disabled = false;
}

// Show confirmation dialog
function showConfirmDialog(message, onConfirm, onCancel = null) {
    if (confirm(message)) {
        onConfirm();
    } else if (onCancel) {
        onCancel();
    }
}

// Booking management functions
function editBooking(id) {
    // Find the booking to edit
    const booking = bookings.find(b => b.id === id);
    if (!booking) return;
    
    // Populate the form with the booking data
    document.getElementById('bookingDate').value = booking.date;
    document.getElementById('roomSelect').value = booking.room_id;
    document.getElementById('startTime').value = booking.start_time;
    document.getElementById('endTime').value = booking.end_time;
    document.getElementById('bookerName').value = booking.booker;
    document.getElementById('phoneNumber').value = booking.phone;
    
    // Set zoom usage
    const zoomRadio = document.querySelector(`input[name="zoomUsage"][value="${booking.zoom}"]`);
    if (zoomRadio) zoomRadio.checked = true;
    
    document.getElementById('documents').value = booking.documents || '';
    
    // Switch to booking section
    showSection('booking');
    
    // Scroll to form
    document.getElementById('booking-section').scrollIntoView({ behavior: 'smooth' });
}

function confirmDeleteBooking(id) {
    if (confirm('คุณแน่ใจหรือไม่ว่าต้องการยกเลิกการจองนี้?')) {
        deleteBooking(id);
    }
}

async function deleteBooking(id) {
    try {
        const res = await fetch(`${API}?action=delete&id=${id}`, {
            method: 'GET' // Google Apps Script only supports GET/POST/DELETE via doGet/doPost
        });

        const result = await res.json();

        if (result.ok) {
            showAlert('ยกเลิกการจองเรียบร้อยแล้ว', 'success');

            // Remove from local bookings
            bookings = bookings.filter(b => b.id !== id);

            // Refresh views if needed
            if (currentSection === 'manage') {
                loadBookingsList();
            } else if (currentSection === 'calendar') {
                generateCalendar();
            }
        } else {
            showAlert(result.error || 'การยกเลิกการจองล้มเหลว', 'error');
        }
    } catch (error) {
        console.error('Error deleting booking:', error);
        showAlert('เกิดข้อผิดพลาดในการยกเลิกการจอง', 'error');
    }
}

// Close modal when clicking outside
document.getElementById('bookingModal').addEventListener('click', function(e) {
    if (e.target === this) {
        closeModal();
    }
});

// Add delete booking function (to be implemented in backend)
async function cancelBooking() {
    if (!currentBookingId) {
        showAlert('ไม่พบข้อมูลการจอง', 'error');
        return;
    }
    
    if (confirm('คุณแน่ใจหรือไม่ว่าต้องการยกเลิกการจองนี้?')) {
        await deleteBooking(currentBookingId);
        closeModal();
    }
}