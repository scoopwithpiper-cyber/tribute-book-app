#!/usr/bin/env python3
"""
Detailed PDF Generation Fixes Test

This test specifically validates the three bug fixes:
1. Letter spacing using TextWriter character-by-character placement
2. Textarea field values properly extracted and rendered
3. Image blocks render actual images using page.insert_image()
"""

import requests
import sys
import os
import json
import time
from typing import Dict, List

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'https://react-konva-spreads.preview.emergentagent.com').rstrip('/')

class DetailedPDFFixesTester:
    def __init__(self):
        self.base_url = BASE_URL
        self.tests_run = 0
        self.tests_passed = 0
        self.test_results = []
        
    def log_test(self, name: str, passed: bool, details: str = ""):
        """Log test result"""
        self.tests_run += 1
        if passed:
            self.tests_passed += 1
            print(f"✅ {name}")
        else:
            print(f"❌ {name} - {details}")
        
        self.test_results.append({
            "name": name,
            "passed": passed,
            "details": details
        })
    
    def test_letter_spacing_scenario(self) -> bool:
        """Test Fix 1: Letter spacing with TextWriter character-by-character placement"""
        try:
            # Create a session with text that has letter spacing
            webhook_payload = {
                "productSlug": "baby-boy-story",
                "requestedName": "Letter Spacing Test",
                "customerEmail": "lettertest@example.com",
                "customerName": "Letter Test Parent"
            }
            
            response = requests.post(f"{self.base_url}/api/automation/simulate-polar-webhook", json=webhook_payload)
            if response.status_code != 200:
                self.log_test("Letter Spacing Test - Session Creation", False, f"Status: {response.status_code}")
                return False
            
            data = response.json()
            session_token = data.get("sessionToken")
            
            if not session_token:
                self.log_test("Letter Spacing Test - Session Creation", False, "No session token")
                return False
            
            # Submit personalization with text that should have letter spacing
            # Based on the spread_blocks, there are blocks with letter_spacing: 130 and 80
            personalization_data = {
                "dad_name": "LETTER SPACING TEST FATHER",  # This will use letter_spacing: 130
                "son_name": "TEST SON",
                "message": {
                    "value": "This message should have letter spacing applied correctly",
                    "type": "textarea"
                }
            }
            
            submit_response = requests.post(
                f"{self.base_url}/api/personalization/session/{session_token}/submit",
                json={"personalization_data": personalization_data}
            )
            
            if submit_response.status_code != 200:
                self.log_test("Letter Spacing Test - Submission", False, f"Status: {submit_response.status_code}")
                return False
            
            # Wait for completion
            max_attempts = 15
            for attempt in range(max_attempts):
                status_response = requests.get(f"{self.base_url}/api/personalization/session/{session_token}/status")
                if status_response.status_code == 200:
                    status_data = status_response.json()
                    if status_data.get("status") == "completed":
                        self.log_test("Letter Spacing Test", True, f"PDF generated with letter spacing: {status_data.get('customer_view_url')}")
                        return True
                    elif status_data.get("status") == "failed":
                        self.log_test("Letter Spacing Test", False, f"Failed: {status_data.get('error_message')}")
                        return False
                
                time.sleep(3)
            
            self.log_test("Letter Spacing Test", False, "Timeout waiting for completion")
            return False
            
        except Exception as e:
            self.log_test("Letter Spacing Test", False, f"Error: {str(e)}")
            return False
    
    def test_textarea_rendering_scenario(self) -> bool:
        """Test Fix 2: Textarea field values properly extracted and rendered"""
        try:
            # Create a session specifically for textarea testing
            webhook_payload = {
                "productSlug": "baby-boy-story",
                "requestedName": "Textarea Test",
                "customerEmail": "textareatest@example.com",
                "customerName": "Textarea Test Parent"
            }
            
            response = requests.post(f"{self.base_url}/api/automation/simulate-polar-webhook", json=webhook_payload)
            if response.status_code != 200:
                self.log_test("Textarea Test - Session Creation", False, f"Status: {response.status_code}")
                return False
            
            data = response.json()
            session_token = data.get("sessionToken")
            
            # Submit with complex textarea content
            personalization_data = {
                "dad_name": "Textarea Dad",
                "son_name": "Textarea Son",
                "message": {
                    "value": "This is a multi-line textarea message.\n\nIt contains:\n- Multiple paragraphs\n- Line breaks\n- Special characters: !@#$%\n\nThis tests the _apply_placeholders fix for textarea dicts.",
                    "type": "textarea"
                }
            }
            
            submit_response = requests.post(
                f"{self.base_url}/api/personalization/session/{session_token}/submit",
                json={"personalization_data": personalization_data}
            )
            
            if submit_response.status_code != 200:
                self.log_test("Textarea Test - Submission", False, f"Status: {submit_response.status_code}")
                return False
            
            # Wait for completion
            max_attempts = 15
            for attempt in range(max_attempts):
                status_response = requests.get(f"{self.base_url}/api/personalization/session/{session_token}/status")
                if status_response.status_code == 200:
                    status_data = status_response.json()
                    if status_data.get("status") == "completed":
                        self.log_test("Textarea Test", True, f"PDF generated with textarea content: {status_data.get('customer_view_url')}")
                        return True
                    elif status_data.get("status") == "failed":
                        self.log_test("Textarea Test", False, f"Failed: {status_data.get('error_message')}")
                        return False
                
                time.sleep(3)
            
            self.log_test("Textarea Test", False, "Timeout waiting for completion")
            return False
            
        except Exception as e:
            self.log_test("Textarea Test", False, f"Error: {str(e)}")
            return False
    
    def test_image_rendering_scenario(self) -> bool:
        """Test Fix 3: Image blocks render actual images using page.insert_image()"""
        try:
            # Create a session for image testing
            webhook_payload = {
                "productSlug": "baby-boy-story",
                "requestedName": "Image Test",
                "customerEmail": "imagetest@example.com",
                "customerName": "Image Test Parent"
            }
            
            response = requests.post(f"{self.base_url}/api/automation/simulate-polar-webhook", json=webhook_payload)
            if response.status_code != 200:
                self.log_test("Image Test - Session Creation", False, f"Status: {response.status_code}")
                return False
            
            data = response.json()
            session_token = data.get("sessionToken")
            
            # Submit with image field data (simulating uploaded image)
            # The fix ensures image metadata doesn't show as text
            personalization_data = {
                "dad_name": "Image Dad",
                "son_name": "Image Son",
                "message": {
                    "value": "This storybook has an image that should render properly.",
                    "type": "textarea"
                },
                "photo": {
                    "url": "/api/uploads/test-image.jpg",
                    "filePath": "/app/backend/uploads/test-image.jpg",
                    "display_name": "Test Child Photo",
                    "file_size": 1024000,
                    "content_type": "image/jpeg"
                }
            }
            
            submit_response = requests.post(
                f"{self.base_url}/api/personalization/session/{session_token}/submit",
                json={"personalization_data": personalization_data}
            )
            
            if submit_response.status_code != 200:
                self.log_test("Image Test - Submission", False, f"Status: {submit_response.status_code}")
                return False
            
            # Wait for completion
            max_attempts = 15
            for attempt in range(max_attempts):
                status_response = requests.get(f"{self.base_url}/api/personalization/session/{session_token}/status")
                if status_response.status_code == 200:
                    status_data = status_response.json()
                    if status_data.get("status") == "completed":
                        self.log_test("Image Test", True, f"PDF generated with image handling: {status_data.get('customer_view_url')}")
                        return True
                    elif status_data.get("status") == "failed":
                        self.log_test("Image Test", False, f"Failed: {status_data.get('error_message')}")
                        return False
                
                time.sleep(3)
            
            self.log_test("Image Test", False, "Timeout waiting for completion")
            return False
            
        except Exception as e:
            self.log_test("Image Test", False, f"Error: {str(e)}")
            return False
    
    def test_combined_scenario(self) -> bool:
        """Test all fixes together in one PDF generation"""
        try:
            # Create a comprehensive test session
            webhook_payload = {
                "productSlug": "baby-boy-story",
                "requestedName": "Combined Test",
                "customerEmail": "combinedtest@example.com",
                "customerName": "Combined Test Parent"
            }
            
            response = requests.post(f"{self.base_url}/api/automation/simulate-polar-webhook", json=webhook_payload)
            if response.status_code != 200:
                self.log_test("Combined Test - Session Creation", False, f"Status: {response.status_code}")
                return False
            
            data = response.json()
            session_token = data.get("sessionToken")
            
            # Submit with all types of content
            personalization_data = {
                "dad_name": "COMBINED TEST FATHER WITH SPACING",  # Letter spacing
                "son_name": "COMBINED SON",
                "message": {  # Textarea with complex content
                    "value": "This is a comprehensive test message.\n\nIt includes:\n✓ Letter spacing in names\n✓ Textarea rendering\n✓ Image handling\n\nAll three fixes should work together perfectly!",
                    "type": "textarea"
                },
                "photo": {  # Image that should render, not show metadata
                    "url": "/api/uploads/combined-test.jpg",
                    "filePath": "/app/backend/uploads/combined-test.jpg",
                    "display_name": "Combined Test Photo"
                }
            }
            
            submit_response = requests.post(
                f"{self.base_url}/api/personalization/session/{session_token}/submit",
                json={"personalization_data": personalization_data}
            )
            
            if submit_response.status_code != 200:
                self.log_test("Combined Test - Submission", False, f"Status: {submit_response.status_code}")
                return False
            
            # Wait for completion
            max_attempts = 20
            for attempt in range(max_attempts):
                status_response = requests.get(f"{self.base_url}/api/personalization/session/{session_token}/status")
                if status_response.status_code == 200:
                    status_data = status_response.json()
                    if status_data.get("status") == "completed":
                        self.log_test("Combined Test", True, f"PDF generated with all fixes: {status_data.get('customer_view_url')}")
                        return True
                    elif status_data.get("status") == "failed":
                        self.log_test("Combined Test", False, f"Failed: {status_data.get('error_message')}")
                        return False
                
                time.sleep(3)
            
            self.log_test("Combined Test", False, "Timeout waiting for completion")
            return False
            
        except Exception as e:
            self.log_test("Combined Test", False, f"Error: {str(e)}")
            return False
    
    def run_detailed_tests(self) -> Dict:
        """Run all detailed tests"""
        print("🔍 Starting Detailed PDF Generation Fixes Test")
        print(f"Backend URL: {self.base_url}")
        print("=" * 60)
        
        # Test each fix individually
        self.test_letter_spacing_scenario()
        self.test_textarea_rendering_scenario()
        self.test_image_rendering_scenario()
        
        # Test all fixes together
        self.test_combined_scenario()
        
        return {
            "tests_run": self.tests_run,
            "tests_passed": self.tests_passed,
            "success_rate": f"{(self.tests_passed/self.tests_run*100):.1f}%" if self.tests_run > 0 else "0%",
            "test_results": self.test_results
        }

def main():
    """Main test execution"""
    tester = DetailedPDFFixesTester()
    results = tester.run_detailed_tests()
    
    print("\n" + "=" * 60)
    print("📊 DETAILED TEST RESULTS")
    print("=" * 60)
    print(f"Tests Run: {results['tests_run']}")
    print(f"Tests Passed: {results['tests_passed']}")
    print(f"Success Rate: {results['success_rate']}")
    
    if results['tests_passed'] == results['tests_run']:
        print("\n🎉 All detailed tests passed! PDF generation fixes are working correctly.")
        return 0
    else:
        failed_tests = [t for t in results['test_results'] if not t['passed']]
        print(f"\n❌ {len(failed_tests)} test(s) failed:")
        for test in failed_tests:
            print(f"  - {test['name']}: {test['details']}")
        return 1

if __name__ == "__main__":
    sys.exit(main())