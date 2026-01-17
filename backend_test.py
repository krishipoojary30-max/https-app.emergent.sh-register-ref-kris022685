import requests
import sys
import json
from datetime import datetime
import time

class TelegramAppTester:
    def __init__(self, base_url="https://chatwave-815.preview.emergentagent.com"):
        self.base_url = base_url
        self.token = None
        self.user_id = None
        self.tests_run = 0
        self.tests_passed = 0
        self.test_results = []

    def log_test(self, name, success, details=""):
        """Log test result"""
        self.tests_run += 1
        if success:
            self.tests_passed += 1
            print(f"✅ {name} - PASSED")
        else:
            print(f"❌ {name} - FAILED: {details}")
        
        self.test_results.append({
            "test": name,
            "success": success,
            "details": details
        })

    def run_test(self, name, method, endpoint, expected_status, data=None, headers=None):
        """Run a single API test"""
        url = f"{self.base_url}/api/{endpoint}"
        test_headers = {'Content-Type': 'application/json'}
        
        if self.token:
            test_headers['Authorization'] = f'Bearer {self.token}'
        
        if headers:
            test_headers.update(headers)

        print(f"\n🔍 Testing {name}...")
        print(f"   URL: {url}")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=test_headers, timeout=10)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=test_headers, timeout=10)
            elif method == 'PUT':
                response = requests.put(url, json=data, headers=test_headers, timeout=10)

            success = response.status_code == expected_status
            
            if success:
                self.log_test(name, True)
                try:
                    return True, response.json()
                except:
                    return True, response.text
            else:
                error_msg = f"Expected {expected_status}, got {response.status_code}"
                try:
                    error_detail = response.json()
                    error_msg += f" - {error_detail}"
                except:
                    error_msg += f" - {response.text[:200]}"
                
                self.log_test(name, False, error_msg)
                return False, {}

        except Exception as e:
            self.log_test(name, False, f"Network error: {str(e)}")
            return False, {}

    def test_auth_register_email(self):
        """Test user registration with email"""
        timestamp = int(time.time())
        test_data = {
            "name": f"Test User {timestamp}",
            "email": f"test{timestamp}@example.com",
            "password": "TestPass123!"
        }
        
        success, response = self.run_test(
            "Register with Email",
            "POST",
            "auth/register",
            200,
            data=test_data
        )
        
        if success and 'token' in response:
            self.token = response['token']
            self.user_id = response['user']['id']
            return True
        return False

    def test_auth_register_phone(self):
        """Test user registration with phone"""
        timestamp = int(time.time())
        test_data = {
            "name": f"Phone User {timestamp}",
            "phone": f"+1555{timestamp % 10000:04d}",
            "password": "TestPass123!"
        }
        
        success, response = self.run_test(
            "Register with Phone",
            "POST",
            "auth/register",
            200,
            data=test_data
        )
        
        return success and 'token' in response

    def test_auth_login_email(self):
        """Test login with email"""
        # First register a user
        timestamp = int(time.time())
        email = f"login{timestamp}@example.com"
        password = "TestPass123!"
        
        register_data = {
            "name": f"Login Test {timestamp}",
            "email": email,
            "password": password
        }
        
        # Register
        success, _ = self.run_test(
            "Register for Login Test",
            "POST",
            "auth/register",
            200,
            data=register_data
        )
        
        if not success:
            return False
        
        # Now test login
        login_data = {
            "identifier": email,
            "password": password
        }
        
        success, response = self.run_test(
            "Login with Email",
            "POST",
            "auth/login",
            200,
            data=login_data
        )
        
        return success and 'token' in response

    def test_auth_me(self):
        """Test getting current user info"""
        if not self.token:
            self.log_test("Get Current User", False, "No token available")
            return False
            
        success, response = self.run_test(
            "Get Current User",
            "GET",
            "auth/me",
            200
        )
        
        return success and 'id' in response

    def test_users_search(self):
        """Test user search functionality"""
        if not self.token:
            self.log_test("Search Users", False, "No token available")
            return False
            
        success, response = self.run_test(
            "Search Users",
            "GET",
            "users?q=test",
            200
        )
        
        return success and isinstance(response, list)

    def test_create_direct_chat(self):
        """Test creating a direct chat"""
        if not self.token:
            self.log_test("Create Direct Chat", False, "No token available")
            return False
        
        # First create another user to chat with
        timestamp = int(time.time())
        other_user_data = {
            "name": f"Chat Partner {timestamp}",
            "email": f"partner{timestamp}@example.com",
            "password": "TestPass123!"
        }
        
        success, other_user_response = self.run_test(
            "Register Chat Partner",
            "POST",
            "auth/register",
            200,
            data=other_user_data
        )
        
        if not success:
            return False
        
        other_user_id = other_user_response['user']['id']
        
        # Create direct chat
        chat_data = {
            "type": "direct",
            "participant_ids": [other_user_id]
        }
        
        success, response = self.run_test(
            "Create Direct Chat",
            "POST",
            "chats",
            200,
            data=chat_data
        )
        
        if success and 'id' in response:
            self.chat_id = response['id']
            return True
        return False

    def test_create_group_chat(self):
        """Test creating a group chat"""
        if not self.token:
            self.log_test("Create Group Chat", False, "No token available")
            return False
        
        # Create two users for the group
        timestamp = int(time.time())
        users_data = [
            {
                "name": f"Group Member 1 {timestamp}",
                "email": f"member1_{timestamp}@example.com",
                "password": "TestPass123!"
            },
            {
                "name": f"Group Member 2 {timestamp}",
                "email": f"member2_{timestamp}@example.com",
                "password": "TestPass123!"
            }
        ]
        
        participant_ids = []
        for i, user_data in enumerate(users_data):
            success, response = self.run_test(
                f"Register Group Member {i+1}",
                "POST",
                "auth/register",
                200,
                data=user_data
            )
            
            if success:
                participant_ids.append(response['user']['id'])
        
        if len(participant_ids) < 2:
            self.log_test("Create Group Chat", False, "Failed to create group members")
            return False
        
        # Create group chat
        chat_data = {
            "type": "group",
            "participant_ids": participant_ids,
            "name": f"Test Group {timestamp}"
        }
        
        success, response = self.run_test(
            "Create Group Chat",
            "POST",
            "chats",
            200,
            data=chat_data
        )
        
        return success and 'id' in response

    def test_get_chats(self):
        """Test getting user's chats"""
        if not self.token:
            self.log_test("Get Chats", False, "No token available")
            return False
            
        success, response = self.run_test(
            "Get User Chats",
            "GET",
            "chats",
            200
        )
        
        return success and isinstance(response, list)

    def test_send_message(self):
        """Test sending a text message"""
        if not self.token or not hasattr(self, 'chat_id'):
            self.log_test("Send Message", False, "No token or chat available")
            return False
        
        message_data = {
            "chat_id": self.chat_id,
            "content": f"Test message at {datetime.now()}",
            "type": "text"
        }
        
        success, response = self.run_test(
            "Send Text Message",
            "POST",
            "messages",
            200,
            data=message_data
        )
        
        if success and 'id' in response:
            self.message_id = response['id']
            return True
        return False

    def test_get_messages(self):
        """Test getting chat messages"""
        if not self.token or not hasattr(self, 'chat_id'):
            self.log_test("Get Messages", False, "No token or chat available")
            return False
            
        success, response = self.run_test(
            "Get Chat Messages",
            "GET",
            f"chats/{self.chat_id}/messages",
            200
        )
        
        return success and isinstance(response, list)

    def test_poll_messages(self):
        """Test polling for new messages"""
        if not self.token or not hasattr(self, 'chat_id'):
            self.log_test("Poll Messages", False, "No token or chat available")
            return False
            
        success, response = self.run_test(
            "Poll New Messages",
            "GET",
            f"chats/{self.chat_id}/poll",
            200
        )
        
        return success and isinstance(response, list)

    def test_update_message_status(self):
        """Test updating message status"""
        if not self.token or not hasattr(self, 'message_id'):
            self.log_test("Update Message Status", False, "No token or message available")
            return False
        
        status_data = {
            "message_ids": [self.message_id],
            "status": "read"
        }
        
        success, response = self.run_test(
            "Update Message Status",
            "PUT",
            "messages/status",
            200,
            data=status_data
        )
        
        return success and 'updated' in response

    def test_file_upload(self):
        """Test file upload functionality"""
        if not self.token:
            self.log_test("File Upload", False, "No token available")
            return False
        
        # Create a simple test file
        test_content = "This is a test file content"
        
        try:
            # Use requests to upload file
            url = f"{self.base_url}/api/upload"
            headers = {'Authorization': f'Bearer {self.token}'}
            
            files = {'file': ('test.txt', test_content, 'text/plain')}
            
            print(f"\n🔍 Testing File Upload...")
            print(f"   URL: {url}")
            
            response = requests.post(url, headers=headers, files=files, timeout=10)
            
            success = response.status_code == 200
            
            if success:
                response_data = response.json()
                if 'url' in response_data:
                    self.log_test("File Upload", True)
                    return True
                else:
                    self.log_test("File Upload", False, "No URL in response")
                    return False
            else:
                error_msg = f"Expected 200, got {response.status_code}"
                try:
                    error_detail = response.json()
                    error_msg += f" - {error_detail}"
                except:
                    error_msg += f" - {response.text[:200]}"
                
                self.log_test("File Upload", False, error_msg)
                return False
                
        except Exception as e:
            self.log_test("File Upload", False, f"Network error: {str(e)}")
            return False

    def run_all_tests(self):
        """Run all tests in sequence"""
        print("🚀 Starting Telegram-like App Backend Tests")
        print(f"📡 Testing against: {self.base_url}")
        print("=" * 60)
        
        # Authentication Tests
        print("\n📋 AUTHENTICATION TESTS")
        self.test_auth_register_email()
        self.test_auth_register_phone()
        self.test_auth_login_email()
        self.test_auth_me()
        
        # User Tests
        print("\n👥 USER TESTS")
        self.test_users_search()
        
        # Chat Tests
        print("\n💬 CHAT TESTS")
        self.test_create_direct_chat()
        self.test_create_group_chat()
        self.test_get_chats()
        
        # Message Tests
        print("\n📨 MESSAGE TESTS")
        self.test_send_message()
        self.test_get_messages()
        self.test_poll_messages()
        self.test_update_message_status()
        
        # File Upload Tests
        print("\n📎 FILE UPLOAD TESTS")
        self.test_file_upload()
        
        # Print Results
        print("\n" + "=" * 60)
        print(f"📊 TEST RESULTS: {self.tests_passed}/{self.tests_run} tests passed")
        
        if self.tests_passed == self.tests_run:
            print("🎉 All tests passed!")
            return 0
        else:
            print("❌ Some tests failed!")
            print("\nFailed tests:")
            for result in self.test_results:
                if not result['success']:
                    print(f"  - {result['test']}: {result['details']}")
            return 1

def main():
    tester = TelegramAppTester()
    return tester.run_all_tests()

if __name__ == "__main__":
    sys.exit(main())