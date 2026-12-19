ENV["RAILS_ENV"] = "test"
require_relative "../config/environment"
require "rails/test_help"

class AccountSecurityTest < ActionDispatch::IntegrationTest
  setup do
    @email = "rider-#{SecureRandom.hex(6)}@example.test"
    @registration = { name: "Rider", email: @email, password: "test-password", password_confirmation: "test-password" }
  end

  def register(overrides = {})
    post "/api/v1/auth/register", params: @registration.merge(overrides), as: :json
  end

  test "email is stored in lower case and a second account cannot differ only by case" do
    register(email: " #{@email.upcase} ")
    assert_response :created
    assert_equal @email, response.parsed_body.dig("user", "email")

    register(email: @email.capitalize)
    assert_response :unprocessable_entity
    assert_equal 1, User.where("lower(email) = ?", @email).count
  end

  test "login accepts the email in any case" do
    register
    post "/api/v1/auth/login", params: { email: @email.upcase, password: "test-password" }, as: :json
    assert_response :success
    assert response.parsed_body["token"].present?
  end

  test "an account stored with upper case before normalization still signs in" do
    legacy = User.new(name: "Legacy", email: @email, password: "test-password")
    legacy.save!
    legacy.update_column(:email, @email.capitalize)
    post "/api/v1/auth/login", params: { email: @email, password: "test-password" }, as: :json
    assert_response :success
  end

  test "login refuses a wrong password and an unknown account alike" do
    register
    post "/api/v1/auth/login", params: { email: @email, password: "wrong-password" }, as: :json
    assert_response :unauthorized
    known = response.parsed_body
    post "/api/v1/auth/login", params: { email: "nobody-#{@email}", password: "wrong-password" }, as: :json
    assert_response :unauthorized
    assert_equal known, response.parsed_body
  end

  test "a name longer than the limit is refused" do
    register(name: "n" * (User::NAME_MAX_LENGTH + 1))
    assert_response :unprocessable_entity
    assert_nil User.find_by_normalized_email(@email)
  end

  test "the reserved community domain cannot be registered" do
    register(email: "Comunidade.PR@TrackRide.com")
    assert_response :unprocessable_entity
    assert_nil User.find_by_normalized_email("comunidade.pr@trackride.com")
  end

  test "a community account never receives a reset token" do
    community = User.create!(name: "TrackRide PR", email: "comunidade.pr@trackride.com", password: "test-password")
    post "/api/v1/auth/forgot_password", params: { email: community.email }, as: :json
    assert_response :success
    assert_nil community.reload.reset_password_token
  end

  test "a regular account still receives a reset token" do
    register
    post "/api/v1/auth/forgot_password", params: { email: @email.upcase }, as: :json
    assert_response :success
    assert User.find_by_normalized_email(@email).reset_password_token.present?
  end
end
