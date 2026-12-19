module Api
  module V1
    class RoutesController < BaseController
      before_action :set_route, only: [ :show, :update, :destroy ]
      before_action :set_public_route, only: [ :like, :unlike, :complete ]

      def index
        routes = current_user.routes.includes(:route_stops).recent
        routes = routes.select(Route.column_names - [ "path_coords" ]) if params[:summary] == "1"
        since = parse_since_date(params[:since])
        routes = routes.where("created_at >= ?", since) if since
        routes = routes.limit(page_limit(20)).offset([ params[:offset].to_i, 0 ].max)

        render json: {
          routes: routes.map { |r| route_response(r, summary: params[:summary] == "1") },
          total: current_user.routes.count
        }
      end

      def explore
        lat = params[:lat].to_f
        lon = params[:lon].to_f
        radius = [ (params[:radius] || 80).to_i, 200 ].min * 1000

        routes = Route.publicly_visible
          .select(Route.column_names - [ "path_coords" ])
          .includes(:user, :route_stops, :route_likes, :route_completions)
          .where.not(user_id: current_user.id)
          .where("ST_DWithin(origin_coords, ST_SetSRID(ST_MakePoint(?, ?), 4326)::geography, ?)", lon, lat, radius)
          .order(score: :desc)
          .limit(page_limit(10))

        render json: {
          routes: routes.map { |r| explore_response(r) },
          total: routes.size
        }
      end

      def show
        render json: { route: route_response(@route) }
      end

      def create
        if params[:client_id].present?
          route = RecordRide.call(user: current_user, attributes: route_params, completed_route_id: params[:completed_route_id])
          return render json: { route: route_response(route) }, status: :created
        end

        if params[:origin_coords].present? && params[:destination_coords].present?
          existing = current_user.routes.find_by(
            origin_name: params[:origin_name],
            destination_name: params[:destination_name]
          )
          if existing
            return render json: { error: "Rota já existe no histórico" }, status: :conflict
          end
        end

        route = current_user.routes.new(route_params)

        if route.save
          render json: { route: route_response(route) }, status: :created
        else
          render json: { errors: route.errors.full_messages }, status: :unprocessable_entity
        end
      rescue ActiveRecord::RecordInvalid => error
        render json: { errors: error.record.errors.full_messages }, status: :unprocessable_entity
      end

      def update
        attributes = route_params
        blocked = sharing_block(attributes)
        return render json: { error: blocked[:error] }, status: blocked[:status] if blocked

        replacing_stops = params.key?(:route_stops_attributes)
        updated = ActiveRecord::Base.transaction do
          @route.route_stops.destroy_all if replacing_stops
          @route.update(attributes) || raise(ActiveRecord::Rollback)
          true
        end

        if updated
          render json: { route: route_response(@route.reload) }
        else
          render json: { errors: @route.errors.full_messages }, status: :unprocessable_entity
        end
      end

      def destroy
        @route.destroy
        head :no_content
      end

      def like
        RouteLike.find_or_create_by(user: current_user, route: @route)
        render json: { likes_count: @route.route_likes.count }
      end

      def unlike
        RouteLike.find_by(user: current_user, route: @route)&.destroy
        render json: { likes_count: @route.route_likes.count }
      end

      def complete
        current_user.with_lock { RouteCompletion.record(user: current_user, route: @route) }
        render json: { times_completed: @route.reload.times_completed }
      end

      private

      def page_limit(default)
        params[:limit].present? ? params[:limit].to_i.clamp(1, 50) : default
      end

      def parse_since_date(value)
        return nil if value.blank?
        Date.parse(value.to_s)
      rescue Date::Error
        nil
      end

      def set_route
        @route = current_user.routes.find_by(id: params[:id])
        render json: { error: "Rota não encontrada" }, status: :not_found unless @route
      end

      def set_public_route
        @route = Route.publicly_visible.find_by(id: params[:id])
        render json: { error: "Rota não encontrada" }, status: :not_found unless @route
      end

      def sharing_block(attributes)
        will_be_public = attributes.key?(:public) ? ActiveModel::Type::Boolean.new.cast(attributes[:public]) : @route.public
        return nil unless will_be_public

        changes_shared_trip = %i[distance_km origin_coords destination_coords].any? { |key| attributes.key?(key) }
        return nil if @route.public && !changes_shared_trip

        distance_km = attributes.key?(:distance_km) ? attributes[:distance_km].presence&.to_f : @route.distance_km
        if distance_km.present?
          return { error: "Rota muito curta para compartilhar (mínimo 2 km)", status: :unprocessable_entity } if distance_km < 2
          return { error: "Rota muito longa para compartilhar (máximo 1.000 km)", status: :unprocessable_entity } if distance_km > 1000
        end

        origin = attributes[:origin_coords] || @route.origin_coords
        destination = attributes[:destination_coords] || @route.destination_coords
        duplicated = Route.publicly_visible
          .where.not(id: @route.id)
          .where("ST_DWithin(origin_coords, ?::geography, 5000) AND ST_DWithin(destination_coords, ?::geography, 5000)", origin, destination)
          .exists?
        return { error: "Já existe uma rota pública com esse trajeto", status: :conflict } if duplicated

        nil
      end

      def route_params
        permitted = params.permit(
          :name, :origin_name, :destination_name,
          :distance_km, :duration_minutes, :score, :public, :completed, :client_id,
          origin_coords: [], destination_coords: [], path_coords: [],
          route_stops_attributes: [ :name, :stop_type, :sort_order, position: [] ]
        )

        permitted.delete(:client_id) unless action_name == "create"
        permitted.delete(:public) if action_name == "create"
        permitted[:score] = permitted[:score].to_i.clamp(Route::SCORE_RANGE) if permitted[:score].present?
        { name: Route::NAME_MAX_LENGTH, origin_name: Route::PLACE_NAME_MAX_LENGTH, destination_name: Route::PLACE_NAME_MAX_LENGTH }.each do |key, max|
          permitted[key] = permitted[key].to_s.first(max) if permitted[key].present?
        end
        geo_params = build_geo_params(permitted)
        ride_stats = RideStatsSanitizer.call(params[:ride_stats])
        geo_params[:ride_stats] = ride_stats if ride_stats && action_name == "create"
        geo_params
      end

      def build_geo_params(permitted)
        result = permitted.except(:origin_coords, :destination_coords, :path_coords, :route_stops_attributes)

        if permitted[:origin_coords].present?
          lon, lat = permitted[:origin_coords].map(&:to_f)
          result[:origin_coords] = "POINT(#{lon} #{lat})"
        end

        if permitted[:destination_coords].present?
          lon, lat = permitted[:destination_coords].map(&:to_f)
          result[:destination_coords] = "POINT(#{lon} #{lat})"
        end

        if permitted[:path_coords].present?
          coords = permitted[:path_coords].map(&:to_f)
          if coords.size >= 4 && coords.size.even?
            points = evenly_sampled(coords.each_slice(2).to_a, Route::MAX_PATH_POINTS).map { |lon, lat| "#{lon} #{lat}" }.join(", ")
            result[:path_coords] = "LINESTRING(#{points})"
          end
        end

        if permitted[:route_stops_attributes].present?
          result[:route_stops_attributes] = permitted[:route_stops_attributes].map do |stop|
            attrs = stop.except(:position)
            attrs[:name] = attrs[:name].to_s.first(Route::PLACE_NAME_MAX_LENGTH) if attrs[:name].present?
            if stop[:position].present?
              lon, lat = stop[:position].map(&:to_f)
              attrs[:position] = "POINT(#{lon} #{lat})"
            end
            attrs
          end
        end

        result
      end

      def evenly_sampled(points, max)
        return points if points.size <= max

        last = points.size - 1
        Array.new(max) { |index| points[(index * last.to_f / (max - 1)).round] }
      end

      def route_response(route, summary: false)
        {
          id: route.id,
          client_id: route.client_id,
          name: route.name,
          origin_name: route.origin_name,
          destination_name: route.destination_name,
          origin_coords: coords_to_array(route.origin_coords),
          destination_coords: coords_to_array(route.destination_coords),
          path_coords: summary ? nil : linestring_to_array(route.path_coords),
          distance_km: route.distance_km,
          duration_minutes: route.duration_minutes,
          score: route.score,
          public: route.public,
          completed: route.completed,
          ride_stats: route.user_id == current_user.id ? route.ride_stats : nil,
          stops: route.route_stops.map { |s| stop_response(s) },
          created_at: route.created_at,
          updated_at: route.updated_at
        }
      end

      def explore_response(route)
        route_response(route, summary: true).merge(
          author_name: route.user.name,
          likes_count: route.route_likes.size,
          times_completed: route.times_completed,
          liked_by_user: route.route_likes.any? { |l| l.user_id == current_user.id },
          completed_by_user: route.route_completions.any? { |c| c.user_id == current_user.id }
        )
      end

      def stop_response(stop)
        {
          id: stop.id,
          name: stop.name,
          stop_type: stop.stop_type,
          position: coords_to_array(stop.position),
          sort_order: stop.sort_order
        }
      end

      def coords_to_array(point)
        return nil unless point
        [ point.x, point.y ]
      end

      def linestring_to_array(line)
        return nil unless line
        line.points.map { |p| [ p.x, p.y ] }
      end
    end
  end
end
