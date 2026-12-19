ENV["RAILS_ENV"] = "test"
require_relative "../config/environment"
require "rails/test_help"

class RouteLimitsTest < ActionDispatch::IntegrationTest
  setup do
    @user = User.create!(name: "Rider", email: "limits-#{SecureRandom.hex(6)}@example.test", password: "test-password")
    @headers = { "Authorization" => "Bearer #{JwtService.encode(@user.id)}" }
    @attributes = {
      name: "Planned ride", origin_name: "A", destination_name: "B",
      origin_coords: [ -48.5, -27.5 ], destination_coords: [ -48.6, -27.6 ],
      path_coords: [ -48.5, -27.5, -48.6, -27.6 ], distance_km: 12
    }
  end

  def create_route(overrides = {})
    post "/api/v1/routes", params: @attributes.merge(overrides), headers: @headers, as: :json
    response.parsed_body["route"]
  end

  def public_route_of_another_user(origin: "POINT(-48.5 -27.5)", destination: "POINT(-48.6 -27.6)")
    owner = User.create!(name: "Owner", email: "owner-#{SecureRandom.hex(6)}@example.test", password: "test-password")
    owner.routes.create!(name: "Community ride", origin_name: "Start", destination_name: "End",
      origin_coords: origin, destination_coords: destination, public: true)
  end

  test "a route cannot be created already public" do
    route = create_route(public: true)
    assert_response :created
    assert_equal false, route["public"]
  end

  test "score is kept inside the known range" do
    assert_equal 100, create_route(score: 999_999)["score"]
    assert_equal 0, create_route(origin_name: "C", score: -50)["score"]
  end

  test "names are cut to the stored limit" do
    route = create_route(name: "n" * 5_000, origin_name: "o" * 5_000, destination_name: "d" * 5_000)
    assert_response :created
    assert_equal Route::NAME_MAX_LENGTH, route["name"].length
    assert_equal Route::PLACE_NAME_MAX_LENGTH, route["origin_name"].length
    assert_equal Route::PLACE_NAME_MAX_LENGTH, route["destination_name"].length
  end

  test "more stops than the limit are refused" do
    stops = Array.new(Route::MAX_STOPS + 1) { |index| { name: "Stop #{index}", position: [ -48.5, -27.5 ], sort_order: index } }
    create_route(route_stops_attributes: stops)
    assert_response :unprocessable_entity
    assert_equal 0, @user.routes.count
  end

  test "a long path is sampled down and keeps both ends" do
    points = Array.new(Route::MAX_PATH_POINTS + 500) { |index| [ -48.5 - index * 0.00001, -27.5 ] }
    route = create_route(path_coords: points.flatten)
    assert_response :created
    get "/api/v1/routes/#{route["id"]}", headers: @headers
    path = response.parsed_body.dig("route", "path_coords")
    assert_equal Route::MAX_PATH_POINTS, path.length
    assert_in_delta points.first[0], path.first[0], 1e-6
    assert_in_delta points.last[0], path.last[0], 1e-6
  end

  test "sharing rules apply when a public route is edited" do
    route = create_route
    patch "/api/v1/routes/#{route["id"]}", params: { public: true }, headers: @headers, as: :json
    assert_response :success
    patch "/api/v1/routes/#{route["id"]}", params: { distance_km: 5_000 }, headers: @headers, as: :json
    assert_response :unprocessable_entity
    assert_equal 12, @user.routes.find(route["id"]).distance_km
  end

  test "a public route cannot be moved onto another public trip" do
    public_route_of_another_user(origin: "POINT(-49.5 -28.5)", destination: "POINT(-49.6 -28.6)")
    route = create_route
    patch "/api/v1/routes/#{route["id"]}", params: { public: true }, headers: @headers, as: :json
    assert_response :success
    patch "/api/v1/routes/#{route["id"]}",
      params: { origin_coords: [ -49.5, -28.5 ], destination_coords: [ -49.6, -28.6 ] }, headers: @headers, as: :json
    assert_response :conflict
  end

  test "renaming a public route does not run the sharing rules again" do
    route = create_route
    patch "/api/v1/routes/#{route["id"]}", params: { public: true }, headers: @headers, as: :json
    patch "/api/v1/routes/#{route["id"]}", params: { name: "Renamed" }, headers: @headers, as: :json
    assert_response :success
    assert_equal "Renamed", response.parsed_body.dig("route", "name")
  end

  test "completing a public route counts once per rider in the repeat interval" do
    source = public_route_of_another_user
    3.times do
      post "/api/v1/routes/#{source.id}/complete", headers: @headers, as: :json
      assert_response :success
    end
    assert_equal 1, response.parsed_body["times_completed"]
    assert_equal 1, source.reload.route_completions.count

    source.route_completions.update_all(created_at: 2.days.ago)
    post "/api/v1/routes/#{source.id}/complete", headers: @headers, as: :json
    assert_equal 2, response.parsed_body["times_completed"]
  end
end
